package service

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/zentao"
)

type TaskFilter struct {
	ExecutionID int    `json:"executionId"`
	Status      string `json:"status"`
	Type        string `json:"type"`
	AssignedTo  string `json:"assignedTo"`
	Keyword     string `json:"keyword"`
	Page        int    `json:"page"`
	Limit       int    `json:"limit"`
}

type TaskCreateInput struct {
	Execution  int     `json:"execution"`
	Name       string  `json:"name"`
	Type       string  `json:"type"`
	AssignedTo string  `json:"assignedTo"`
	EstStarted string  `json:"estStarted"`
	Deadline   string  `json:"deadline"`
	Pri        int     `json:"pri"`
	Estimate   float64 `json:"estimate"`
	Story      int     `json:"story"`
	Module     int     `json:"module"`
	FromBug    int     `json:"fromBug"`
	Desc       string  `json:"desc"`
}

type TaskUpdateInput struct {
	ID         int     `json:"id"`
	Name       string  `json:"name"`
	Type       string  `json:"type"`
	AssignedTo string  `json:"assignedTo"`
	Pri        int     `json:"pri"`
	Estimate   float64 `json:"estimate"`
	EstStarted string  `json:"estStarted"`
	Deadline   string  `json:"deadline"`
	Story      int     `json:"story"`
	Module     int     `json:"module"`
	FromBug    int     `json:"fromBug"`
}

type TaskTransitionInput struct {
	ID          int     `json:"id"`
	ExecutionID int     `json:"executionId"`
	Action      string  `json:"action"` // start | pause | restart | finish | close | activate | cancel | assign | comment
	AssignedTo  string  `json:"assignedTo"`
	Consumed    float64 `json:"consumed"`
	Left        float64 `json:"left"`
	RealStarted string  `json:"realStarted"`
	FinishedDate string `json:"finishedDate"`
	Comment     string  `json:"comment"`
}

type TaskWorkhourInput struct {
	TaskID   int     `json:"taskId"`
	Date     string  `json:"date"`
	Consumed float64 `json:"consumed"`
	Left     float64 `json:"left"`
	Work     string  `json:"work"`
}

type rawTask struct {
	ID           zentao.FlexInt    `json:"id"`
	Project      zentao.FlexInt    `json:"project"`
	Execution    zentao.FlexInt    `json:"execution"`
	Module       zentao.FlexInt    `json:"module"`
	Story        zentao.FlexInt    `json:"story"`
	FromBug      zentao.FlexInt    `json:"fromBug"`
	Parent       zentao.FlexInt    `json:"parent"`
	Name         zentao.FlexString `json:"name"`
	Type         zentao.FlexString `json:"type"`
	Status       zentao.FlexString `json:"status"`
	Pri          zentao.FlexInt    `json:"pri"`
	Estimate     zentao.FlexFloat  `json:"estimate"`
	Consumed     zentao.FlexFloat  `json:"consumed"`
	Left         zentao.FlexFloat  `json:"left"`
	Deadline     zentao.FlexString `json:"deadline"`
	EstStarted   zentao.FlexString `json:"estStarted"`
	RealStarted  zentao.FlexString `json:"realStarted"`
	Desc         zentao.FlexString `json:"desc"`
	OpenedBy     zentao.FlexUser   `json:"openedBy"`
	OpenedDate   zentao.FlexString `json:"openedDate"`
	AssignedTo   zentao.FlexUser   `json:"assignedTo"`
	FinishedBy   zentao.FlexUser   `json:"finishedBy"`
	FinishedDate zentao.FlexString `json:"finishedDate"`
	ClosedBy     zentao.FlexUser   `json:"closedBy"`
	ClosedDate   zentao.FlexString `json:"closedDate"`
}

func (s *Service) convertTask(r rawTask) zentao.Task {
	return zentao.Task{
		ID:           int(r.ID),
		Project:      int(r.Project),
		Execution:    int(r.Execution),
		Module:       int(r.Module),
		Story:        int(r.Story),
		FromBug:      int(r.FromBug),
		Parent:       int(r.Parent),
		Name:         string(r.Name),
		Type:         string(r.Type),
		Status:       string(r.Status),
		Pri:          int(r.Pri),
		Estimate:     float64(r.Estimate),
		Consumed:     float64(r.Consumed),
		Left:         float64(r.Left),
		Deadline:     string(r.Deadline),
		EstStarted:   string(r.EstStarted),
		RealStarted:  string(r.RealStarted),
		Desc:         string(r.Desc),
		OpenedBy:     s.displayUser(r.OpenedBy.Account, r.OpenedBy.Realname),
		OpenedDate:   string(r.OpenedDate),
		AssignedTo:   r.AssignedTo.Account,
		AssignedName: s.displayUser(r.AssignedTo.Account, r.AssignedTo.Realname),
		FinishedBy:   s.displayUser(r.FinishedBy.Account, r.FinishedBy.Realname),
		FinishedDate: string(r.FinishedDate),
		ClosedBy:     s.displayUser(r.ClosedBy.Account, r.ClosedBy.Realname),
		ClosedDate:   string(r.ClosedDate),
	}
}

func (s *Service) ListProjects(ctx context.Context, page, limit int) (zentao.PagedResult[zentao.Project], *zentao.APIError) {
	if page <= 0 {
		page = 1
	}
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	body, err := s.client.RestRequest(ctx, http.MethodGet, fmt.Sprintf("/projects?page=%d&limit=%d", page, limit), nil)
	if err != nil {
		return zentao.PagedResult[zentao.Project]{Items: []zentao.Project{}}, err
	}
	var raw struct {
		Total    zentao.FlexInt  `json:"total"`
		Projects json.RawMessage `json:"projects"`
	}
	if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr != nil {
		return zentao.PagedResult[zentao.Project]{Items: []zentao.Project{}}, zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析项目列表失败", unmarshalErr.Error())
	}
	type rawProject struct {
		ID            zentao.FlexInt    `json:"id"`
		Name          zentao.FlexString `json:"name"`
		Code          zentao.FlexString `json:"code"`
		Model         zentao.FlexString `json:"model"`
		Status        zentao.FlexString `json:"status"`
		Begin         zentao.FlexString `json:"begin"`
		End           zentao.FlexString `json:"end"`
		PM            zentao.FlexUser   `json:"PM"`
		Desc          zentao.FlexString `json:"desc"`
		Progress      zentao.FlexFloat  `json:"progress"`
		TotalEstimate zentao.FlexFloat  `json:"totalEstimate"`
		TotalConsumed zentao.FlexFloat  `json:"totalConsumed"`
		TotalLeft     zentao.FlexFloat  `json:"totalLeft"`
	}
	list := zentao.DecodeFlexibleList[rawProject](raw.Projects)
	items := make([]zentao.Project, 0, len(list))
	for _, p := range list {
		items = append(items, zentao.Project{
			ID:            int(p.ID),
			Name:          string(p.Name),
			Code:          string(p.Code),
			Model:         string(p.Model),
			Status:        string(p.Status),
			Begin:         string(p.Begin),
			End:           string(p.End),
			PM:            s.displayUser(p.PM.Account, p.PM.Realname),
			Desc:          string(p.Desc),
			Progress:      float64(p.Progress),
			TotalEstimate: float64(p.TotalEstimate),
			TotalConsumed: float64(p.TotalConsumed),
			TotalLeft:     float64(p.TotalLeft),
		})
	}
	total := int(raw.Total)
	if total == 0 {
		total = len(items)
	}
	return zentao.PagedResult[zentao.Project]{Items: items, Total: total, Page: page, Limit: limit}, nil
}

func (s *Service) ListExecutions(ctx context.Context, projectID int) ([]zentao.Execution, *zentao.APIError) {
	if projectID <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "projectId 无效")
	}
	body, err := s.client.RestRequest(ctx, http.MethodGet, fmt.Sprintf("/projects/%d/executions", projectID), nil)
	if err != nil {
		return nil, err
	}
	var raw struct {
		Executions json.RawMessage `json:"executions"`
	}
	if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr != nil {
		return nil, zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析执行列表失败", unmarshalErr.Error())
	}
	type rawExec struct {
		ID            zentao.FlexInt    `json:"id"`
		Project       zentao.FlexInt    `json:"project"`
		Name          zentao.FlexString `json:"name"`
		Code          zentao.FlexString `json:"code"`
		Type          zentao.FlexString `json:"type"`
		Status        zentao.FlexString `json:"status"`
		Begin         zentao.FlexString `json:"begin"`
		End           zentao.FlexString `json:"end"`
		Days          zentao.FlexInt    `json:"days"`
		PM            zentao.FlexUser   `json:"PM"`
		Desc          zentao.FlexString `json:"desc"`
		TotalEstimate zentao.FlexFloat  `json:"totalEstimate"`
		TotalConsumed zentao.FlexFloat  `json:"totalConsumed"`
		TotalLeft     zentao.FlexFloat  `json:"totalLeft"`
		Progress      zentao.FlexFloat  `json:"progress"`
	}
	list := zentao.DecodeFlexibleList[rawExec](raw.Executions)
	out := make([]zentao.Execution, 0, len(list))
	for _, e := range list {
		est, con, left := float64(e.TotalEstimate), float64(e.TotalConsumed), float64(e.TotalLeft)
		prog := float64(e.Progress)
		if prog == 0 && (con+left) > 0 {
			prog = (con / (con + left)) * 100
		}
		out = append(out, zentao.Execution{
			ID:            int(e.ID),
			Project:       int(e.Project),
			Name:          string(e.Name),
			Code:          string(e.Code),
			Type:          string(e.Type),
			Status:        string(e.Status),
			Begin:         string(e.Begin),
			End:           string(e.End),
			Days:          int(e.Days),
			PM:            s.displayUser(e.PM.Account, e.PM.Realname),
			Desc:          string(e.Desc),
			TotalEstimate: est,
			TotalConsumed: con,
			TotalLeft:     left,
			Progress:      prog,
		})
	}
	return out, nil
}

func (s *Service) GetExecution(ctx context.Context, id int) (*zentao.Execution, *zentao.APIError) {
	if id <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "executionId 无效")
	}
	body, err := s.client.RestRequest(ctx, http.MethodGet, fmt.Sprintf("/executions/%d", id), nil)
	if err != nil {
		return nil, err
	}
	var e struct {
		ID            zentao.FlexInt    `json:"id"`
		Project       zentao.FlexInt    `json:"project"`
		Name          zentao.FlexString `json:"name"`
		Code          zentao.FlexString `json:"code"`
		Type          zentao.FlexString `json:"type"`
		Status        zentao.FlexString `json:"status"`
		Begin         zentao.FlexString `json:"begin"`
		End           zentao.FlexString `json:"end"`
		Days          zentao.FlexInt    `json:"days"`
		PM            zentao.FlexUser   `json:"PM"`
		Desc          zentao.FlexString `json:"desc"`
		TotalEstimate zentao.FlexFloat  `json:"totalEstimate"`
		TotalConsumed zentao.FlexFloat  `json:"totalConsumed"`
		TotalLeft     zentao.FlexFloat  `json:"totalLeft"`
		Progress      zentao.FlexFloat  `json:"progress"`
	}
	if unmarshalErr := json.Unmarshal(body, &e); unmarshalErr != nil {
		return nil, zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析执行详情失败", unmarshalErr.Error())
	}
	return &zentao.Execution{
		ID:            int(e.ID),
		Project:       int(e.Project),
		Name:          string(e.Name),
		Code:          string(e.Code),
		Type:          string(e.Type),
		Status:        string(e.Status),
		Begin:         string(e.Begin),
		End:           string(e.End),
		Days:          int(e.Days),
		PM:            s.displayUser(e.PM.Account, e.PM.Realname),
		Desc:          string(e.Desc),
		TotalEstimate: float64(e.TotalEstimate),
		TotalConsumed: float64(e.TotalConsumed),
		TotalLeft:     float64(e.TotalLeft),
		Progress:      float64(e.Progress),
	}, nil
}

func (s *Service) ListTasks(ctx context.Context, filter TaskFilter) (zentao.PagedResult[zentao.Task], *zentao.APIError) {
	if filter.ExecutionID <= 0 {
		return zentao.PagedResult[zentao.Task]{Items: []zentao.Task{}}, zentao.NewError(zentao.ErrInvalidParams, "executionId 无效")
	}
	body, err := s.client.RestRequest(ctx, http.MethodGet, fmt.Sprintf("/executions/%d/tasks", filter.ExecutionID), nil)
	if err != nil {
		return zentao.PagedResult[zentao.Task]{Items: []zentao.Task{}}, err
	}
	var raw struct {
		Tasks json.RawMessage `json:"tasks"`
	}
	if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr != nil {
		return zentao.PagedResult[zentao.Task]{Items: []zentao.Task{}}, zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析任务列表失败", unmarshalErr.Error())
	}
	list := zentao.DecodeFlexibleList[rawTask](raw.Tasks)
	filtered := make([]zentao.Task, 0, len(list))
	for _, r := range list {
		item := s.convertTask(r)
		if filter.Status != "" && filter.Status != "all" && !strings.EqualFold(item.Status, filter.Status) {
			continue
		}
		if filter.Type != "" && filter.Type != "all" && !strings.EqualFold(item.Type, filter.Type) {
			continue
		}
		if filter.AssignedTo != "" && !strings.EqualFold(item.AssignedTo, filter.AssignedTo) {
			continue
		}
		if !matchesKeyword(filter.Keyword, item.Name, item.Desc, intStr(item.ID)) {
			continue
		}
		filtered = append(filtered, item)
	}
	return paginateSlice(filtered, filter.Page, filter.Limit), nil
}

func (s *Service) GetTask(ctx context.Context, id int) (*zentao.Task, *zentao.APIError) {
	if id <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "任务 ID 无效")
	}
	var task zentao.Task
	haveTask := false

	body, restErr := s.client.RestRequest(ctx, http.MethodGet, fmt.Sprintf("/tasks/%d", id), nil)
	if restErr == nil {
		var raw rawTask
		if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr == nil && int(raw.ID) > 0 {
			task = s.convertTask(raw)
			haveTask = true
		} else if unmarshalErr != nil {
			restErr = zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析任务详情失败", unmarshalErr.Error())
		}
	}

	// Enrich from built-in JSON (and fall back to it completely when REST v1 fails or returns HTML).
	data, pageErr := s.client.PageGet(ctx, "task", "view", []zentao.QueryParam{{Key: "taskID", Value: intStr(id)}})
	if pageErr == nil {
		var p struct {
			Actions json.RawMessage `json:"actions"`
			Users   json.RawMessage `json:"users"`
			Task    struct {
				rawTask
				Efforts json.RawMessage `json:"efforts"`
			} `json:"task"`
		}
		if json.Unmarshal(data, &p) == nil {
			s.mergeUserMap(zentao.DecodeStringMap(p.Users))
			if !haveTask && int(p.Task.ID) > 0 {
				task = s.convertTask(p.Task.rawTask)
				haveTask = true
			}
			task.Actions = decodeActions(p.Actions)
			type rawEffort struct {
				ID       zentao.FlexInt    `json:"id"`
				Date     zentao.FlexString `json:"date"`
				Consumed zentao.FlexFloat  `json:"consumed"`
				Left     zentao.FlexFloat  `json:"left"`
				Work     zentao.FlexString `json:"work"`
				Account  zentao.FlexString `json:"account"`
			}
			effs := zentao.DecodeFlexibleList[rawEffort](p.Task.Efforts)
			if len(effs) > 0 {
				task.Efforts = make([]zentao.EffortRecord, 0, len(effs))
				for _, e := range effs {
					task.Efforts = append(task.Efforts, zentao.EffortRecord{
						ID:       int(e.ID),
						Date:     string(e.Date),
						Consumed: float64(e.Consumed),
						Left:     float64(e.Left),
						Work:     string(e.Work),
						Account:  s.displayUser(string(e.Account), ""),
					})
				}
			}
		}
	}

	if !haveTask {
		if restErr != nil {
			return nil, restErr
		}
		if pageErr != nil {
			return nil, pageErr
		}
		return nil, zentao.NewError(zentao.ErrUpstream, "未能获取任务详情")
	}
	return &task, nil
}

func (s *Service) CreateTask(ctx context.Context, in TaskCreateInput) (*zentao.Task, *zentao.APIError) {
	if in.Execution <= 0 || strings.TrimSpace(in.Name) == "" {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "execution 和 name 为必填项")
	}
	taskType := strings.TrimSpace(in.Type)
	if taskType == "" {
		taskType = "devel"
	}
	today := time.Now().Format("2006-01-02")
	estStarted := strings.TrimSpace(in.EstStarted)
	if estStarted == "" {
		estStarted = today
	}
	deadline := strings.TrimSpace(in.Deadline)
	if deadline == "" {
		deadline = today
	}
	openedBy := s.client.Config().Username
	if p := s.Status().Profile; p != nil && p.Account != "" {
		openedBy = p.Account
	}
	assignedTo := strings.TrimSpace(in.AssignedTo)
	if assignedTo == "" {
		assignedTo = openedBy
	}
	pri := in.Pri
	if pri <= 0 {
		pri = 3
	}
	payload := map[string]any{
		"name":       strings.TrimSpace(in.Name),
		"type":       taskType,
		"assignedTo": assignedTo,
		"estStarted": estStarted,
		"deadline":   deadline,
		"openedBy":   openedBy,
		"openedDate": today,
		"pri":        pri,
	}
	if in.Estimate > 0 {
		payload["estimate"] = in.Estimate
	}
	if in.Story > 0 {
		payload["story"] = in.Story
	}
	if in.Module > 0 {
		payload["module"] = in.Module
	}
	if in.FromBug > 0 {
		payload["fromBug"] = in.FromBug
	}
	if in.Desc != "" {
		payload["desc"] = in.Desc
	}
	body, err := s.client.RestRequest(ctx, http.MethodPost, fmt.Sprintf("/executions/%d/tasks", in.Execution), payload)
	if err != nil {
		return nil, err
	}
	var raw rawTask
	if json.Unmarshal(body, &raw) == nil && raw.ID > 0 {
		t := s.convertTask(raw)
		return &t, nil
	}
	return &zentao.Task{Execution: in.Execution, Name: in.Name, Type: taskType, Pri: pri}, nil
}

func (s *Service) UpdateTask(ctx context.Context, in TaskUpdateInput) (map[string]any, *zentao.APIError) {
	if in.ID <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "任务 ID 无效")
	}
	payload := map[string]any{}
	if in.Name != "" {
		payload["name"] = strings.TrimSpace(in.Name)
	}
	if in.Type != "" {
		payload["type"] = strings.TrimSpace(in.Type)
	}
	if in.AssignedTo != "" {
		payload["assignedTo"] = strings.TrimSpace(in.AssignedTo)
	}
	if in.Pri > 0 {
		payload["pri"] = in.Pri
	}
	if in.Estimate > 0 {
		payload["estimate"] = in.Estimate
	}
	if in.EstStarted != "" {
		payload["estStarted"] = strings.TrimSpace(in.EstStarted)
	}
	if in.Deadline != "" {
		payload["deadline"] = strings.TrimSpace(in.Deadline)
	}
	if in.Story > 0 {
		payload["story"] = in.Story
	}
	if in.Module > 0 {
		payload["module"] = in.Module
	}
	if in.FromBug > 0 {
		payload["fromBug"] = in.FromBug
	}
	if _, err := s.client.RestRequest(ctx, http.MethodPut, fmt.Sprintf("/tasks/%d", in.ID), payload); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": in.ID, "message": "任务已更新"}, nil
}

func (s *Service) resolveTaskAssignee(ctx context.Context, taskID int, explicit string) string {
	if trimmed := strings.TrimSpace(explicit); trimmed != "" {
		return trimmed
	}
	if task, err := s.GetTask(ctx, taskID); err == nil && task != nil {
		if a := strings.TrimSpace(task.AssignedTo); a != "" && !strings.EqualFold(a, "closed") {
			return a
		}
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.profile != nil {
		if a := strings.TrimSpace(s.profile.Account); a != "" {
			return a
		}
	}
	return ""
}

func (s *Service) TransitionTask(ctx context.Context, in TaskTransitionInput) (map[string]any, *zentao.APIError) {
	if in.ID <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "任务 ID 无效")
	}
	params := []zentao.QueryParam{{Key: "taskID", Value: intStr(in.ID)}}
	form := url.Values{}
	// Always include at least one key so ZenTao's PHP if(!empty($_POST)) branch triggers.
	form.Set("comment", in.Comment)
	nowDateTime := time.Now().Format("2006-01-02 15:04:05")
	action := strings.ToLower(strings.TrimSpace(in.Action))

	switch action {
	case "start":
		if assignedTo := s.resolveTaskAssignee(ctx, in.ID, in.AssignedTo); assignedTo != "" {
			form.Set("assignedTo", assignedTo)
		}
		form.Set("realStarted", nonEmptyStr(in.RealStarted, nowDateTime))
		form.Set("consumed", floatStr(in.Consumed))
		form.Set("left", floatStr(in.Left))
		if _, err := s.client.PagePost(ctx, "task", "start", params, form); err != nil {
			return nil, err
		}
	case "pause":
		if _, err := s.client.PagePost(ctx, "task", "pause", params, form); err != nil {
			return nil, err
		}
	case "restart":
		if assignedTo := s.resolveTaskAssignee(ctx, in.ID, in.AssignedTo); assignedTo != "" {
			form.Set("assignedTo", assignedTo)
		}
		form.Set("realStarted", nonEmptyStr(in.RealStarted, nowDateTime))
		form.Set("consumed", floatStr(in.Consumed))
		form.Set("left", floatStr(in.Left))
		if _, err := s.client.PagePost(ctx, "task", "restart", params, form); err != nil {
			return nil, err
		}
	case "finish":
		form.Set("currentConsumed", floatStr(in.Consumed))
		form.Set("consumed", floatStr(in.Consumed))
		form.Set("left", "0")
		form.Set("realStarted", nonEmptyStr(in.RealStarted, nowDateTime))
		form.Set("finishedDate", nonEmptyStr(in.FinishedDate, nowDateTime))
		if assignedTo := s.resolveTaskAssignee(ctx, in.ID, in.AssignedTo); assignedTo != "" {
			form.Set("assignedTo", assignedTo)
		}
		if _, err := s.client.PagePost(ctx, "task", "finish", params, form); err != nil {
			return nil, err
		}
	case "close":
		resp, err := s.client.PagePost(ctx, "task", "close", params, form)
		if err != nil {
			return nil, err
		}
		var viewCheck struct {
			Task struct {
				Status zentao.FlexString `json:"status"`
			} `json:"task"`
		}
		if json.Unmarshal(resp, &viewCheck) == nil {
			st := strings.TrimSpace(string(viewCheck.Task.Status))
			if st != "" && !strings.EqualFold(st, "closed") {
				return nil, zentao.NewError(
					zentao.ErrUpstream,
					fmt.Sprintf("关闭任务失败：当前任务状态为「%s」，禅道仅允许关闭「已完成」或「已取消」状态的任务，或当前账号无关闭权限", st),
				)
			}
		}
	case "activate":
		if assignedTo := s.resolveTaskAssignee(ctx, in.ID, in.AssignedTo); assignedTo != "" {
			form.Set("assignedTo", assignedTo)
		}
		if in.Left > 0 {
			form.Set("left", floatStr(in.Left))
		}
		if _, err := s.client.PagePost(ctx, "task", "activate", params, form); err != nil {
			return nil, err
		}
	case "cancel":
		if _, err := s.client.PagePost(ctx, "task", "cancel", params, form); err != nil {
			return nil, err
		}
	case "assign":
		if strings.TrimSpace(in.AssignedTo) == "" {
			return nil, zentao.NewError(zentao.ErrInvalidParams, "指派操作必须提供 assignedTo")
		}
		assignParams := []zentao.QueryParam{}
		if in.ExecutionID > 0 {
			assignParams = append(assignParams, zentao.QueryParam{Key: "executionID", Value: intStr(in.ExecutionID)})
		}
		assignParams = append(assignParams, zentao.QueryParam{Key: "taskID", Value: intStr(in.ID)})
		form.Set("assignedTo", strings.TrimSpace(in.AssignedTo))
		if in.Left > 0 {
			form.Set("left", floatStr(in.Left))
		}
		if _, err := s.client.PagePost(ctx, "task", "assignTo", assignParams, form); err != nil {
			return nil, err
		}
	case "comment":
		if strings.TrimSpace(in.Comment) == "" {
			return nil, zentao.NewError(zentao.ErrInvalidParams, "备注内容不能为空")
		}
		if _, err := s.client.PagePost(ctx, "task", "edit", params, form); err != nil {
			return nil, err
		}
	default:
		return nil, zentao.NewError(zentao.ErrInvalidParams, "不支持的任务流转动作: "+action)
	}
	return map[string]any{"success": true, "id": in.ID, "action": action}, nil
}

// RecordTaskWorkhour uses ZenTao 20.4's exact built-in function name: task/recordWorkhour.
func (s *Service) RecordTaskWorkhour(ctx context.Context, in TaskWorkhourInput) (map[string]any, *zentao.APIError) {
	if in.TaskID <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "taskId 无效")
	}
	if in.Consumed <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "消耗工时必须大于 0")
	}
	if in.Left < 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "剩余工时不能小于 0")
	}
	date := nonEmptyStr(in.Date, time.Now().Format("2006-01-02"))
	params := []zentao.QueryParam{{Key: "taskID", Value: intStr(in.TaskID)}}
	form := url.Values{}
	form.Set("id[1]", "1")
	form.Set("date[1]", date)
	form.Set("consumed[1]", floatStr(in.Consumed))
	form.Set("left[1]", floatStr(in.Left))
	form.Set("work[1]", strings.TrimSpace(in.Work))
	if _, err := s.client.PagePost(ctx, "task", "recordWorkhour", params, form); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "taskId": in.TaskID, "date": date, "consumed": in.Consumed, "left": in.Left}, nil
}

func (s *Service) DeleteTask(ctx context.Context, id int) (map[string]any, *zentao.APIError) {
	if id <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "任务 ID 无效")
	}
	if _, err := s.client.RestRequest(ctx, http.MethodDelete, fmt.Sprintf("/tasks/%d", id), nil); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": id, "message": "任务已删除"}, nil
}

func nonEmptyStr(v, fallback string) string {
	v = strings.TrimSpace(v)
	if v == "" {
		return fallback
	}
	return v
}
