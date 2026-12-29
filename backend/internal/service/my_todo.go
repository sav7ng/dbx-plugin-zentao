package service

import (
	"bytes"
	"context"
	"encoding/json"
	"net/url"
	"sort"
	"strings"
	"time"

	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/zentao"
)

type DynamicFilter struct {
	Type      string `json:"type"`
	HideLogin bool   `json:"hideLogin"`
	Keyword   string `json:"keyword"`
}

type TodoFilter struct {
	Type   string `json:"type"`
	Status string `json:"status"`
	Page   int    `json:"page"`
	Limit  int    `json:"limit"`
}

type TodoInput struct {
	Name       string `json:"name"`
	Date       string `json:"date"`
	Type       string `json:"type"`
	Pri        int    `json:"pri"`
	Status     string `json:"status"`
	AssignedTo string `json:"assignedTo"`
	ObjectID   int    `json:"objectId"`
	Begin      string `json:"begin"`
	End        string `json:"end"`
	Desc       string `json:"desc"`
	Private    bool   `json:"private"`
}

type TodoTransitionInput struct {
	ID         int    `json:"id"`
	Action     string `json:"action"` // start | finish | close | activate | assign
	AssignedTo string `json:"assignedTo"`
	Date       string `json:"date"`
}

type rawTodo struct {
	ID         zentao.FlexInt    `json:"id"`
	Account    zentao.FlexString `json:"account"`
	Date       zentao.FlexString `json:"date"`
	Begin      zentao.FlexString `json:"begin"`
	End        zentao.FlexString `json:"end"`
	Type       zentao.FlexString `json:"type"`
	Pri        zentao.FlexInt    `json:"pri"`
	Name       zentao.FlexString `json:"name"`
	Desc       zentao.FlexString `json:"desc"`
	Status     zentao.FlexString `json:"status"`
	Private    zentao.FlexBool   `json:"private"`
	AssignedTo zentao.FlexUser   `json:"assignedTo"`
	IDValue    zentao.FlexInt    `json:"idvalue"`
}

func (s *Service) convertTodo(r rawTodo) zentao.Todo {
	return zentao.Todo{
		ID:           int(r.ID),
		Account:      string(r.Account),
		Date:         string(r.Date),
		Begin:        string(r.Begin),
		End:          string(r.End),
		Type:         string(r.Type),
		Pri:          int(r.Pri),
		Name:         string(r.Name),
		Desc:         string(r.Desc),
		Status:       string(r.Status),
		Private:      bool(r.Private),
		AssignedTo:   r.AssignedTo.Account,
		AssignedName: s.displayUser(r.AssignedTo.Account, r.AssignedTo.Realname),
		IDValue:      int(r.IDValue),
	}
}

func (s *Service) ListTodos(ctx context.Context, filter TodoFilter) (zentao.PagedResult[zentao.Todo], int, int, *zentao.APIError) {
	todoType := strings.TrimSpace(filter.Type)
	if todoType == "" {
		todoType = "all"
	}
	status := strings.TrimSpace(filter.Status)
	if status == "" {
		status = "all"
	}
	page := filter.Page
	if page <= 0 {
		page = 1
	}
	limit := filter.Limit
	if limit <= 0 {
		limit = 50
	}
	// Exact ZenTao 20.4 positional signature:
	// todo($type, $userID, $status, $orderBy, $recTotal, $recPerPage, $pageID)
	params := []zentao.QueryParam{
		{Key: "type", Value: todoType},
		{Key: "userID", Value: "0"},
		{Key: "status", Value: status},
		{Key: "orderBy", Value: "date_desc"},
		{Key: "recTotal", Value: "0"},
		{Key: "recPerPage", Value: intStr(limit)},
		{Key: "pageID", Value: intStr(page)},
	}
	data, err := s.client.PageGet(ctx, "my", "todo", params)
	if err != nil {
		return zentao.PagedResult[zentao.Todo]{Items: []zentao.Todo{}}, 0, 0, err
	}
	var raw struct {
		Todos      json.RawMessage `json:"todos"`
		Users      json.RawMessage `json:"users"`
		WaitCount  zentao.FlexInt  `json:"waitCount"`
		DoingCount zentao.FlexInt  `json:"doingCount"`
		Pager      struct {
			RecTotal   zentao.FlexInt `json:"recTotal"`
			RecPerPage zentao.FlexInt `json:"recPerPage"`
			PageID     zentao.FlexInt `json:"pageID"`
		} `json:"pager"`
	}
	if unmarshalErr := json.Unmarshal(data, &raw); unmarshalErr != nil {
		return zentao.PagedResult[zentao.Todo]{Items: []zentao.Todo{}}, 0, 0, zentao.NewErrorWithDetail(zentao.ErrPageAPI, "解析待办列表失败", unmarshalErr.Error())
	}
	s.mergeUserMap(zentao.DecodeStringMap(raw.Users))
	list := zentao.DecodeFlexibleList[rawTodo](raw.Todos)
	items := make([]zentao.Todo, 0, len(list))
	for _, r := range list {
		items = append(items, s.convertTodo(r))
	}
	total := int(raw.Pager.RecTotal)
	if total == 0 {
		total = len(items)
	}
	return zentao.PagedResult[zentao.Todo]{Items: items, Total: total, Page: page, Limit: limit}, int(raw.WaitCount), int(raw.DoingCount), nil
}

func (s *Service) MyAssignedItems(ctx context.Context, kind string, limit int) (map[string]any, *zentao.APIError) {
	mode := strings.ToLower(strings.TrimSpace(kind))
	if mode == "" {
		mode = "task"
	}
	if limit <= 0 || limit > 200 {
		limit = 50
	}

	// Exact ZenTao 20.4 positional signature:
	// work($mode, $type, $param, $orderBy, $recTotal, $recPerPage, $pageID)
	params := []zentao.QueryParam{
		{Key: "mode", Value: mode},
		{Key: "type", Value: "assignedTo"},
		{Key: "param", Value: "0"},
		{Key: "orderBy", Value: "id_desc"},
		{Key: "recTotal", Value: "0"},
		{Key: "recPerPage", Value: intStr(limit)},
		{Key: "pageID", Value: "1"},
	}
	data, err := s.client.PageGet(ctx, "my", "work", params)
	if err != nil {
		return nil, err
	}

	var raw struct {
		Tasks     json.RawMessage            `json:"tasks"`
		Bugs      json.RawMessage            `json:"bugs"`
		Stories   json.RawMessage            `json:"stories"`
		Users     json.RawMessage            `json:"users"`
		TodoCount map[string]zentao.FlexInt  `json:"todoCount"`
		Pager     struct {
			RecTotal   zentao.FlexInt `json:"recTotal"`
			RecPerPage zentao.FlexInt `json:"recPerPage"`
			PageID     zentao.FlexInt `json:"pageID"`
			PageTotal  zentao.FlexInt `json:"pageTotal"`
		} `json:"pager"`
	}
	if unmarshalErr := json.Unmarshal(data, &raw); unmarshalErr != nil {
		return nil, zentao.NewErrorWithDetail(zentao.ErrPageAPI, "解析我的工作列表失败", unmarshalErr.Error())
	}
	s.mergeUserMap(zentao.DecodeStringMap(raw.Users))

	todoCount := map[string]int{}
	for k, v := range raw.TodoCount {
		todoCount[k] = int(v)
	}
	recTotal := int(raw.Pager.RecTotal)

	switch mode {
	case "task":
		list := zentao.DecodeFlexibleList[rawTask](raw.Tasks)
		items := make([]zentao.Task, 0, len(list))
		for _, r := range list {
			items = append(items, s.convertTask(r))
		}
		total := recTotal
		if total == 0 {
			total = len(items)
		}
		if c, ok := todoCount["task"]; ok && c > total {
			total = c
		}
		return map[string]any{"kind": "task", "items": items, "total": total, "todoCount": todoCount, "pager": raw.Pager}, nil
	case "bug":
		list := zentao.DecodeFlexibleList[rawBug](raw.Bugs)
		items := make([]zentao.Bug, 0, len(list))
		for _, r := range list {
			items = append(items, s.convertBug(r))
		}
		total := recTotal
		if total == 0 {
			total = len(items)
		}
		if c, ok := todoCount["bug"]; ok && c > total {
			total = c
		}
		return map[string]any{"kind": "bug", "items": items, "total": total, "todoCount": todoCount, "pager": raw.Pager}, nil
	case "story":
		list := zentao.DecodeFlexibleList[rawStory](raw.Stories)
		items := make([]zentao.Story, 0, len(list))
		for _, r := range list {
			items = append(items, s.convertStory(r))
		}
		total := recTotal
		if total == 0 {
			total = len(items)
		}
		if c, ok := todoCount["story"]; ok && c > total {
			total = c
		}
		return map[string]any{"kind": "story", "items": items, "total": total, "todoCount": todoCount, "pager": raw.Pager}, nil
	default:
		return nil, zentao.NewError(zentao.ErrInvalidParams, "kind 仅支持 task、bug 或 story")
	}
}

// MyAssignedItemsFiltered wraps MyAssignedItems with optional client-side status
// and keyword filters so AI agents can query specific subsets cleanly.
func (s *Service) MyAssignedItemsFiltered(ctx context.Context, kind, status, keyword string, limit int) (map[string]any, *zentao.APIError) {
	res, err := s.MyAssignedItems(ctx, kind, limit)
	if err != nil {
		return nil, err
	}
	stFilter := strings.ToLower(strings.TrimSpace(status))
	if stFilter == "all" {
		stFilter = ""
	}
	kw := strings.TrimSpace(keyword)
	if stFilter == "" && kw == "" {
		return res, nil
	}

	switch strings.ToLower(strings.TrimSpace(kind)) {
	case "", "task":
		items, _ := res["items"].([]zentao.Task)
		out := make([]zentao.Task, 0, len(items))
		for _, item := range items {
			if stFilter != "" && !strings.EqualFold(item.Status, stFilter) {
				continue
			}
			if !matchesKeyword(kw, item.Name, item.Desc, intStr(item.ID)) {
				continue
			}
			out = append(out, item)
		}
		res["items"] = out
		res["matchedTotal"] = len(out)
	case "bug":
		items, _ := res["items"].([]zentao.Bug)
		out := make([]zentao.Bug, 0, len(items))
		for _, item := range items {
			if stFilter != "" && !strings.EqualFold(item.Status, stFilter) {
				continue
			}
			if !matchesKeyword(kw, item.Title, item.Steps, intStr(item.ID)) {
				continue
			}
			out = append(out, item)
		}
		res["items"] = out
		res["matchedTotal"] = len(out)
	case "story":
		items, _ := res["items"].([]zentao.Story)
		out := make([]zentao.Story, 0, len(items))
		for _, item := range items {
			if stFilter != "" && !strings.EqualFold(item.Status, stFilter) {
				continue
			}
			if !matchesKeyword(kw, item.Title, item.Spec, intStr(item.ID)) {
				continue
			}
			out = append(out, item)
		}
		res["items"] = out
		res["matchedTotal"] = len(out)
	}
	return res, nil
}

func (s *Service) MyDashboard(ctx context.Context) (zentao.MyDashboardData, *zentao.APIError) {
	status := s.Status()
	res := zentao.MyDashboardData{
		Profile:          status.Profile,
		Todos:            []zentao.Todo{},
		AssignedTasks:    []zentao.Task{},
		AssignedBugs:     []zentao.Bug{},
		AssignedStories:  []zentao.Story{},
		PageAPIAvailable: status.PageAPIAvailable,
		PageAPIError:     status.PageAPIError,
	}

	if res.Profile == nil {
		if p, err := s.Profile(ctx); err == nil {
			res.Profile = p
		}
	}

	todos, waitCount, doingCount, todoErr := s.ListTodos(ctx, TodoFilter{Type: "all", Status: "all", Limit: 50})
	if todoErr == nil {
		res.Todos = todos.Items
		res.TodoWaitCount = waitCount
		res.TodoDoingCount = doingCount
		res.PageAPIAvailable = true
		res.PageAPIError = ""
	} else {
		res.PageAPIAvailable = false
		res.PageAPIError = todoErr.Error()
	}

	// Attempt assigned items even if todo check failed, surfacing any page error clearly.
	var firstErr string
	if todoErr != nil {
		firstErr = todoErr.Error()
	}
	if tasks, err := s.MyAssignedItems(ctx, "task", 50); err == nil {
		res.PageAPIAvailable = true
		if items, ok := tasks["items"].([]zentao.Task); ok {
			res.AssignedTasks = items
		}
		if total, ok := tasks["total"].(int); ok {
			res.TaskCount = total
		} else {
			res.TaskCount = len(res.AssignedTasks)
		}
		if tc, ok := tasks["todoCount"].(map[string]int); ok {
			if c, exists := tc["task"]; exists && c > res.TaskCount {
				res.TaskCount = c
			}
			if c, exists := tc["bug"]; exists && c > res.BugCount {
				res.BugCount = c
			}
			if c, exists := tc["story"]; exists && c > res.StoryCount {
				res.StoryCount = c
			}
		}
	} else if firstErr == "" {
		firstErr = err.Error()
	}
	if bugs, err := s.MyAssignedItems(ctx, "bug", 50); err == nil {
		res.PageAPIAvailable = true
		if items, ok := bugs["items"].([]zentao.Bug); ok {
			res.AssignedBugs = items
		}
		if total, ok := bugs["total"].(int); ok {
			res.BugCount = total
		}
	} else if firstErr == "" {
		firstErr = err.Error()
	}
	if stories, err := s.MyAssignedItems(ctx, "story", 50); err == nil {
		res.PageAPIAvailable = true
		if items, ok := stories["items"].([]zentao.Story); ok {
			res.AssignedStories = items
		}
		if total, ok := stories["total"].(int); ok {
			res.StoryCount = total
		}
	} else if firstErr == "" {
		firstErr = err.Error()
	}
	if !res.PageAPIAvailable && firstErr != "" {
		res.PageAPIError = firstErr
	}

	return res, nil
}

func (s *Service) currentAccount() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.profile != nil {
		return strings.TrimSpace(s.profile.Account)
	}
	return ""
}

func normalizeTodoTime(v string) string {
	s := strings.TrimSpace(v)
	s = strings.ReplaceAll(s, ":", "")
	return strings.TrimSpace(s)
}

func (s *Service) CreateTodo(ctx context.Context, in TodoInput) (map[string]any, *zentao.APIError) {
	todoType := strings.TrimSpace(in.Type)
	if todoType == "" {
		todoType = "custom"
	}
	name := strings.TrimSpace(in.Name)
	if todoType == "custom" && name == "" {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "待办名称不能为空")
	}
	if todoType != "custom" && in.ObjectID <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "关联任务/Bug/需求类型的待办必须填写对应对象 ID，或改选 custom（自定义）")
	}

	dateStr := strings.TrimSpace(in.Date)
	if dateStr == "" {
		dateStr = time.Now().Format("2006-01-02")
	}
	pri := in.Pri
	if pri <= 0 {
		pri = 3
	}
	status := nonEmptyStr(in.Status, "wait")
	assignedTo := nonEmptyStr(in.AssignedTo, s.currentAccount())

	form := url.Values{}
	form.Set("type", todoType)
	form.Set("name", name)
	form.Set("status", status)
	form.Set("pri", intStr(pri))
	form.Set("date", dateStr)
	if assignedTo != "" {
		form.Set("assignedTo", assignedTo)
	}
	begin := normalizeTodoTime(in.Begin)
	end := normalizeTodoTime(in.End)
	if begin == "" && end == "" {
		form.Set("begin", "2400")
		form.Set("end", "2400")
		form.Set("switchTime", "1")
	} else {
		if begin == "" {
			begin = "0830"
		}
		if end == "" {
			end = begin
		}
		form.Set("begin", begin)
		form.Set("end", end)
	}
	form.Set("desc", in.Desc)
	if in.Private {
		form.Set("private", "1")
	} else {
		form.Set("private", "0")
	}
	if todoType != "custom" && in.ObjectID > 0 {
		form.Set("objectID", intStr(in.ObjectID))
		form.Set(todoType, intStr(in.ObjectID))
	}

	dateParam := strings.ReplaceAll(dateStr, "-", "")
	params := []zentao.QueryParam{{Key: "date", Value: dateParam}}
	data, err := s.client.PagePost(ctx, "todo", "create", params, form)
	if err != nil {
		return nil, err
	}

	var viewCheck struct {
		Result zentao.FlexString `json:"result"`
		Status zentao.FlexString `json:"status"`
		ID     zentao.FlexInt    `json:"id"`
		Times  json.RawMessage   `json:"times"`
		Title  zentao.FlexString `json:"title"`
	}
	if json.Unmarshal(data, &viewCheck) == nil {
		if len(bytes.TrimSpace(viewCheck.Times)) > 0 && viewCheck.Result == "" && viewCheck.ID == 0 {
			return nil, zentao.NewError(zentao.ErrUpstream, "禅道未保存该待办（返回了表单页），请检查账号权限或表单字段")
		}
	}

	return map[string]any{"success": true, "id": int(viewCheck.ID), "message": "待办已创建", "raw": json.RawMessage(data)}, nil
}

func (s *Service) UpdateTodo(ctx context.Context, id int, in TodoInput) (map[string]any, *zentao.APIError) {
	if id <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "待办 ID 无效")
	}
	todoType := strings.TrimSpace(in.Type)
	if todoType == "" {
		todoType = "custom"
	}
	dateStr := strings.TrimSpace(in.Date)
	if dateStr == "" {
		dateStr = time.Now().Format("2006-01-02")
	}
	pri := in.Pri
	if pri <= 0 {
		pri = 3
	}
	status := nonEmptyStr(in.Status, "wait")
	assignedTo := nonEmptyStr(in.AssignedTo, s.currentAccount())

	form := url.Values{}
	form.Set("type", todoType)
	if strings.TrimSpace(in.Name) != "" {
		form.Set("name", strings.TrimSpace(in.Name))
	}
	form.Set("status", status)
	form.Set("pri", intStr(pri))
	form.Set("date", dateStr)
	if assignedTo != "" {
		form.Set("assignedTo", assignedTo)
	}
	begin := normalizeTodoTime(in.Begin)
	end := normalizeTodoTime(in.End)
	if begin == "" && end == "" {
		form.Set("begin", "2400")
		form.Set("end", "2400")
		form.Set("dateSwitcher", "1")
	} else {
		if begin == "" {
			begin = "0830"
		}
		if end == "" {
			end = begin
		}
		form.Set("begin", begin)
		form.Set("end", end)
	}
	form.Set("desc", in.Desc)
	if in.Private {
		form.Set("private", "1")
	} else {
		form.Set("private", "0")
	}
	if todoType != "custom" && in.ObjectID > 0 {
		form.Set("objectID", intStr(in.ObjectID))
		form.Set(todoType, intStr(in.ObjectID))
	}

	params := []zentao.QueryParam{{Key: "todoID", Value: intStr(id)}}
	data, err := s.client.PagePost(ctx, "todo", "edit", params, form)
	if err != nil {
		return nil, err
	}

	var viewCheck struct {
		Result zentao.FlexString `json:"result"`
		Status zentao.FlexString `json:"status"`
		Times  json.RawMessage   `json:"times"`
	}
	if json.Unmarshal(data, &viewCheck) == nil {
		if len(bytes.TrimSpace(viewCheck.Times)) > 0 && viewCheck.Result == "" && viewCheck.Status == "" {
			return nil, zentao.NewError(zentao.ErrUpstream, "禅道未更新该待办（返回了表单页），请检查账号权限或表单字段")
		}
	}

	return map[string]any{"success": true, "id": id, "message": "待办已更新"}, nil
}

func (s *Service) TransitionTodo(ctx context.Context, in TodoTransitionInput) (map[string]any, *zentao.APIError) {
	if in.ID <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "待办 ID 无效")
	}
	params := []zentao.QueryParam{{Key: "todoID", Value: intStr(in.ID)}}
	action := strings.ToLower(strings.TrimSpace(in.Action))
	switch action {
	case "start":
		if _, err := s.client.PageGet(ctx, "todo", "start", params); err != nil {
			return nil, err
		}
	case "finish":
		if _, err := s.client.PageGet(ctx, "todo", "finish", params); err != nil {
			return nil, err
		}
	case "close":
		if _, err := s.client.PageGet(ctx, "todo", "close", params); err != nil {
			return nil, err
		}
	case "activate":
		if _, err := s.client.PageGet(ctx, "todo", "activate", params); err != nil {
			return nil, err
		}
	case "assign":
		if strings.TrimSpace(in.AssignedTo) == "" {
			return nil, zentao.NewError(zentao.ErrInvalidParams, "指派操作必须提供 assignedTo")
		}
		form := url.Values{"assignedTo": {strings.TrimSpace(in.AssignedTo)}}
		if in.Date != "" {
			form.Set("date", strings.TrimSpace(in.Date))
		}
		if _, err := s.client.PagePost(ctx, "todo", "assignTo", params, form); err != nil {
			return nil, err
		}
	default:
		return nil, zentao.NewError(zentao.ErrInvalidParams, "不支持的待办流转动作: "+action)
	}
	return map[string]any{"success": true, "id": in.ID, "action": action}, nil
}

func (s *Service) DeleteTodo(ctx context.Context, id int) (map[string]any, *zentao.APIError) {
	if id <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "待办 ID 无效")
	}
	params := []zentao.QueryParam{
		{Key: "todoID", Value: intStr(id)},
		{Key: "confirm", Value: "yes"},
	}
	if _, err := s.client.PageGet(ctx, "todo", "delete", params); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": id, "message": "待办已删除"}, nil
}

// MyDynamics calls ZenTao 20.4's m=my&f=dynamic with exact positional ordering:
// dynamic($type, $recTotal, $date, $direction).
func (s *Service) MyDynamics(ctx context.Context, filter DynamicFilter) (zentao.MyDynamicsResult, *zentao.APIError) {
	period := strings.TrimSpace(filter.Type)
	switch strings.ToLower(period) {
	case "", "today":
		period = "today"
	case "all":
		period = "all"
	case "yesterday":
		period = "yesterday"
	case "thisweek":
		period = "thisWeek"
	case "lastweek":
		period = "lastWeek"
	case "thismonth":
		period = "thisMonth"
	case "lastmonth":
		period = "lastMonth"
	default:
		period = "today"
	}

	params := []zentao.QueryParam{
		{Key: "type", Value: period},
		{Key: "recTotal", Value: "0"},
		{Key: "date", Value: ""},
		{Key: "direction", Value: "next"},
	}
	data, err := s.client.PageGet(ctx, "my", "dynamic", params)
	if err != nil {
		return zentao.MyDynamicsResult{Type: period, Groups: []zentao.DynamicDateGroup{}}, err
	}

	var raw struct {
		Type       zentao.FlexString `json:"type"`
		RecTotal   zentao.FlexInt    `json:"recTotal"`
		DateGroups json.RawMessage   `json:"dateGroups"`
		Users      json.RawMessage   `json:"users"`
	}
	if unmarshalErr := json.Unmarshal(data, &raw); unmarshalErr != nil {
		return zentao.MyDynamicsResult{Type: period, Groups: []zentao.DynamicDateGroup{}},
			zentao.NewErrorWithDetail(zentao.ErrPageAPI, "解析我的动态失败", unmarshalErr.Error())
	}
	s.mergeUserMap(zentao.DecodeStringMap(raw.Users))

	type rawDynamic struct {
		ID           zentao.FlexInt    `json:"id"`
		ObjectType   zentao.FlexString `json:"objectType"`
		ObjectID     zentao.FlexInt    `json:"objectID"`
		Product      zentao.FlexString `json:"product"`
		Project      zentao.FlexInt    `json:"project"`
		Execution    zentao.FlexInt    `json:"execution"`
		Actor        zentao.FlexUser   `json:"actor"`
		Action       zentao.FlexString `json:"action"`
		ActionLabel  zentao.FlexString `json:"actionLabel"`
		ObjectLabel  zentao.FlexString `json:"objectLabel"`
		ObjectName   zentao.FlexString `json:"objectName"`
		ObjectLink   zentao.FlexString `json:"objectLink"`
		Date         zentao.FlexString `json:"date"`
		OriginalDate zentao.FlexString `json:"originalDate"`
		Time         zentao.FlexString `json:"time"`
		Comment      zentao.FlexString `json:"comment"`
		Extra        zentao.FlexString `json:"extra"`
		Major        zentao.FlexBool   `json:"major"`
	}

	groups := []zentao.DynamicDateGroup{}
	total := 0
	dg := bytes.TrimSpace(raw.DateGroups)
	if len(dg) > 0 && dg[0] == '{' {
		var objMap map[string]json.RawMessage
		if json.Unmarshal(dg, &objMap) == nil {
			type rankedGroup struct {
				group  zentao.DynamicDateGroup
				newest string
				maxID  int
			}
			ranked := make([]rankedGroup, 0, len(objMap))
			for dateLabel, rawList := range objMap {
				list := zentao.DecodeFlexibleList[rawDynamic](rawList)
				items := make([]zentao.DynamicItem, 0, len(list))
				for _, r := range list {
					action := string(r.Action)
					if filter.HideLogin && (strings.EqualFold(action, "login") || strings.EqualFold(action, "logout")) {
						continue
					}
					item := zentao.DynamicItem{
						ID:           int(r.ID),
						ObjectType:   string(r.ObjectType),
						ObjectID:     int(r.ObjectID),
						Product:      string(r.Product),
						Project:      int(r.Project),
						Execution:    int(r.Execution),
						Actor:        r.Actor.Account,
						ActorName:    s.displayUser(r.Actor.Account, r.Actor.Realname),
						Action:       action,
						ActionLabel:  string(r.ActionLabel),
						ObjectLabel:  string(r.ObjectLabel),
						ObjectName:   string(r.ObjectName),
						ObjectLink:   string(r.ObjectLink),
						Date:         string(r.Date),
						OriginalDate: string(r.OriginalDate),
						Time:         string(r.Time),
						Comment:      string(r.Comment),
						Extra:        string(r.Extra),
						Major:        bool(r.Major),
					}
					if !matchesKeyword(filter.Keyword, item.ActorName, item.ActionLabel, item.ObjectLabel, item.ObjectName, item.Comment, intStr(item.ObjectID)) {
						continue
					}
					items = append(items, item)
				}
				if len(items) == 0 {
					continue
				}
				sort.Slice(items, func(i, j int) bool {
					if items[i].OriginalDate != items[j].OriginalDate {
						return items[i].OriginalDate > items[j].OriginalDate
					}
					return items[i].ID > items[j].ID
				})
				total += len(items)
				ranked = append(ranked, rankedGroup{
					group:  zentao.DynamicDateGroup{Date: dateLabel, Items: items},
					newest: items[0].OriginalDate,
					maxID:  items[0].ID,
				})
			}
			sort.Slice(ranked, func(i, j int) bool {
				if ranked[i].newest != ranked[j].newest {
					return ranked[i].newest > ranked[j].newest
				}
				return ranked[i].maxID > ranked[j].maxID
			})
			for _, rg := range ranked {
				groups = append(groups, rg.group)
			}
		}
	}

	return zentao.MyDynamicsResult{
		Type:     period,
		RecTotal: int(raw.RecTotal),
		Total:    total,
		Groups:   groups,
	}, nil
}
