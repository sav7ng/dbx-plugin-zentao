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

type BugFilter struct {
	ProductID  int    `json:"productId"`
	Status     string `json:"status"`
	Severity   int    `json:"severity"`
	Pri        int    `json:"pri"`
	AssignedTo string `json:"assignedTo"`
	Keyword    string `json:"keyword"`
	Page       int    `json:"page"`
	Limit      int    `json:"limit"`
}

type BugCreateInput struct {
	Product     int      `json:"product"`
	Title       string   `json:"title"`
	Severity    int      `json:"severity"`
	Pri         int      `json:"pri"`
	Type        string   `json:"type"`
	Steps       string   `json:"steps"`
	Execution   int      `json:"execution"`
	Story       int      `json:"story"`
	Task        int      `json:"task"`
	Module      int      `json:"module"`
	AssignedTo  string   `json:"assignedTo"`
	Deadline    string   `json:"deadline"`
	OpenedBuild []string `json:"openedBuild"`
	OS          string   `json:"os"`
	Browser     string   `json:"browser"`
	Keywords    string   `json:"keywords"`
}

type BugUpdateInput struct {
	ID          int      `json:"id"`
	Title       string   `json:"title"`
	Severity    int      `json:"severity"`
	Pri         int      `json:"pri"`
	Type        string   `json:"type"`
	Steps       string   `json:"steps"`
	Execution   int      `json:"execution"`
	Story       int      `json:"story"`
	Task        int      `json:"task"`
	Module      int      `json:"module"`
	Deadline    string   `json:"deadline"`
	OpenedBuild []string `json:"openedBuild"`
	Keywords    string   `json:"keywords"`
}

type BugTransitionInput struct {
	ID            int    `json:"id"`
	Action        string `json:"action"` // confirm | assign | resolve | close | activate | comment
	AssignedTo    string `json:"assignedTo"`
	Resolution    string `json:"resolution"`
	ResolvedBuild string `json:"resolvedBuild"`
	ResolvedDate  string `json:"resolvedDate"`
	Pri           int    `json:"pri"`
	Comment       string `json:"comment"`
}

type rawBug struct {
	ID            zentao.FlexInt    `json:"id"`
	Product       zentao.FlexInt    `json:"product"`
	Project       zentao.FlexInt    `json:"project"`
	Execution     zentao.FlexInt    `json:"execution"`
	Module        zentao.FlexInt    `json:"module"`
	Story         zentao.FlexInt    `json:"story"`
	Task          zentao.FlexInt    `json:"task"`
	Title         zentao.FlexString `json:"title"`
	Severity      zentao.FlexInt    `json:"severity"`
	Pri           zentao.FlexInt    `json:"pri"`
	Type          zentao.FlexString `json:"type"`
	Status        zentao.FlexString `json:"status"`
	Confirmed     zentao.FlexBool   `json:"confirmed"`
	OS            zentao.FlexString `json:"os"`
	Browser       zentao.FlexString `json:"browser"`
	Steps         zentao.FlexString `json:"steps"`
	Keywords      zentao.FlexString `json:"keywords"`
	Deadline      zentao.FlexString `json:"deadline"`
	OpenedBuild   zentao.FlexString `json:"openedBuild"`
	ResolvedBuild zentao.FlexString `json:"resolvedBuild"`
	Resolution    zentao.FlexString `json:"resolution"`
	OpenedBy      zentao.FlexUser   `json:"openedBy"`
	OpenedDate    zentao.FlexString `json:"openedDate"`
	AssignedTo    zentao.FlexUser   `json:"assignedTo"`
	ResolvedBy    zentao.FlexUser   `json:"resolvedBy"`
	ResolvedDate  zentao.FlexString `json:"resolvedDate"`
	ClosedBy      zentao.FlexUser   `json:"closedBy"`
	ClosedDate    zentao.FlexString `json:"closedDate"`
}

func (s *Service) convertBug(r rawBug) zentao.Bug {
	return zentao.Bug{
		ID:            int(r.ID),
		Product:       int(r.Product),
		Project:       int(r.Project),
		Execution:     int(r.Execution),
		Module:        int(r.Module),
		Story:         int(r.Story),
		Task:          int(r.Task),
		Title:         string(r.Title),
		Severity:      int(r.Severity),
		Pri:           int(r.Pri),
		Type:          string(r.Type),
		Status:        string(r.Status),
		Confirmed:     bool(r.Confirmed),
		OS:            string(r.OS),
		Browser:       string(r.Browser),
		Steps:         string(r.Steps),
		Keywords:      string(r.Keywords),
		Deadline:      string(r.Deadline),
		OpenedBuild:   string(r.OpenedBuild),
		ResolvedBuild: string(r.ResolvedBuild),
		Resolution:    string(r.Resolution),
		OpenedBy:      s.displayUser(r.OpenedBy.Account, r.OpenedBy.Realname),
		OpenedDate:    string(r.OpenedDate),
		AssignedTo:    r.AssignedTo.Account,
		AssignedName:  s.displayUser(r.AssignedTo.Account, r.AssignedTo.Realname),
		ResolvedBy:    s.displayUser(r.ResolvedBy.Account, r.ResolvedBy.Realname),
		ResolvedDate:  string(r.ResolvedDate),
		ClosedBy:      s.displayUser(r.ClosedBy.Account, r.ClosedBy.Realname),
		ClosedDate:    string(r.ClosedDate),
	}
}

func (s *Service) ListBugs(ctx context.Context, filter BugFilter) (zentao.PagedResult[zentao.Bug], *zentao.APIError) {
	if filter.ProductID <= 0 {
		return zentao.PagedResult[zentao.Bug]{Items: []zentao.Bug{}}, zentao.NewError(zentao.ErrInvalidParams, "productId 无效")
	}
	body, err := s.client.RestRequest(ctx, http.MethodGet, fmt.Sprintf("/products/%d/bugs", filter.ProductID), nil)
	if err != nil {
		return zentao.PagedResult[zentao.Bug]{Items: []zentao.Bug{}}, err
	}
	var raw struct {
		Bugs json.RawMessage `json:"bugs"`
	}
	if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr != nil {
		return zentao.PagedResult[zentao.Bug]{Items: []zentao.Bug{}}, zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析 Bug 列表失败", unmarshalErr.Error())
	}
	list := zentao.DecodeFlexibleList[rawBug](raw.Bugs)
	filtered := make([]zentao.Bug, 0, len(list))
	for _, r := range list {
		item := s.convertBug(r)
		if filter.Status != "" && filter.Status != "all" && !strings.EqualFold(item.Status, filter.Status) {
			continue
		}
		if filter.Severity > 0 && item.Severity != filter.Severity {
			continue
		}
		if filter.Pri > 0 && item.Pri != filter.Pri {
			continue
		}
		if filter.AssignedTo != "" && !strings.EqualFold(item.AssignedTo, filter.AssignedTo) {
			continue
		}
		if !matchesKeyword(filter.Keyword, item.Title, item.Steps, item.Keywords, intStr(item.ID)) {
			continue
		}
		filtered = append(filtered, item)
	}
	return paginateSlice(filtered, filter.Page, filter.Limit), nil
}

func (s *Service) GetBug(ctx context.Context, id int) (*zentao.Bug, *zentao.APIError) {
	if id <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "Bug ID 无效")
	}
	var bug zentao.Bug
	haveBug := false

	body, restErr := s.client.RestRequest(ctx, http.MethodGet, fmt.Sprintf("/bugs/%d", id), nil)
	if restErr == nil {
		var raw rawBug
		if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr == nil && int(raw.ID) > 0 {
			bug = s.convertBug(raw)
			haveBug = true
		} else if unmarshalErr != nil {
			restErr = zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析 Bug 详情失败", unmarshalErr.Error())
		}
	}

	// Enrich from built-in JSON (and fall back to it completely when REST v1 fails or returns HTML).
	data, pageErr := s.client.PageGet(ctx, "bug", "view", []zentao.QueryParam{{Key: "bugID", Value: intStr(id)}})
	if pageErr == nil {
		var p struct {
			Actions json.RawMessage `json:"actions"`
			Users   json.RawMessage `json:"users"`
			Bug     rawBug          `json:"bug"`
		}
		if json.Unmarshal(data, &p) == nil {
			s.mergeUserMap(zentao.DecodeStringMap(p.Users))
			if !haveBug && int(p.Bug.ID) > 0 {
				bug = s.convertBug(p.Bug)
				haveBug = true
			}
			bug.Actions = decodeActions(p.Actions)
		}
	}

	if !haveBug {
		if restErr != nil {
			return nil, restErr
		}
		if pageErr != nil {
			return nil, pageErr
		}
		return nil, zentao.NewError(zentao.ErrUpstream, "未能获取 Bug 详情")
	}
	return &bug, nil
}

func (s *Service) CreateBug(ctx context.Context, in BugCreateInput) (*zentao.Bug, *zentao.APIError) {
	if in.Product <= 0 || strings.TrimSpace(in.Title) == "" {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "product 和 title 为必填项")
	}
	sev := in.Severity
	if sev <= 0 {
		sev = 3
	}
	pri := in.Pri
	if pri <= 0 {
		pri = 3
	}
	bugType := strings.TrimSpace(in.Type)
	if bugType == "" {
		bugType = "codeerror"
	}
	openedBuild := in.OpenedBuild
	if len(openedBuild) == 0 {
		openedBuild = []string{"trunk"}
	}
	payload := map[string]any{
		"title":       strings.TrimSpace(in.Title),
		"severity":    sev,
		"pri":         pri,
		"type":        bugType,
		"openedBuild": openedBuild,
	}
	if in.Steps != "" {
		payload["steps"] = in.Steps
	}
	if in.Execution > 0 {
		payload["execution"] = in.Execution
	}
	if in.Story > 0 {
		payload["story"] = in.Story
	}
	if in.Task > 0 {
		payload["task"] = in.Task
	}
	if in.Module > 0 {
		payload["module"] = in.Module
	}
	if in.AssignedTo != "" {
		payload["assignedTo"] = strings.TrimSpace(in.AssignedTo)
	}
	if in.Deadline != "" {
		payload["deadline"] = strings.TrimSpace(in.Deadline)
	}
	if in.OS != "" {
		payload["os"] = in.OS
	}
	if in.Browser != "" {
		payload["browser"] = in.Browser
	}
	if in.Keywords != "" {
		payload["keywords"] = in.Keywords
	}
	body, err := s.client.RestRequest(ctx, http.MethodPost, fmt.Sprintf("/products/%d/bugs", in.Product), payload)
	if err != nil {
		return nil, err
	}
	var raw rawBug
	if json.Unmarshal(body, &raw) == nil && raw.ID > 0 {
		b := s.convertBug(raw)
		return &b, nil
	}
	return &zentao.Bug{Product: in.Product, Title: in.Title, Severity: sev, Pri: pri, Type: bugType}, nil
}

func (s *Service) UpdateBug(ctx context.Context, in BugUpdateInput) (map[string]any, *zentao.APIError) {
	if in.ID <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "Bug ID 无效")
	}
	payload := map[string]any{}
	if in.Title != "" {
		payload["title"] = strings.TrimSpace(in.Title)
	}
	if in.Severity > 0 {
		payload["severity"] = in.Severity
	}
	if in.Pri > 0 {
		payload["pri"] = in.Pri
	}
	if in.Type != "" {
		payload["type"] = strings.TrimSpace(in.Type)
	}
	if in.Steps != "" {
		payload["steps"] = in.Steps
	}
	if in.Execution > 0 {
		payload["execution"] = in.Execution
	}
	if in.Story > 0 {
		payload["story"] = in.Story
	}
	if in.Task > 0 {
		payload["task"] = in.Task
	}
	if in.Module > 0 {
		payload["module"] = in.Module
	}
	if in.Deadline != "" {
		payload["deadline"] = strings.TrimSpace(in.Deadline)
	}
	if len(in.OpenedBuild) > 0 {
		payload["openedBuild"] = in.OpenedBuild
	}
	if in.Keywords != "" {
		payload["keywords"] = in.Keywords
	}
	if _, err := s.client.RestRequest(ctx, http.MethodPut, fmt.Sprintf("/bugs/%d", in.ID), payload); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": in.ID, "message": "Bug 已更新"}, nil
}

func (s *Service) resolveBugAssignee(ctx context.Context, bugID int, explicit string) string {
	if trimmed := strings.TrimSpace(explicit); trimmed != "" {
		return trimmed
	}
	if bug, err := s.GetBug(ctx, bugID); err == nil && bug != nil {
		if a := strings.TrimSpace(bug.AssignedTo); a != "" && !strings.EqualFold(a, "closed") {
			return a
		}
		if o := strings.TrimSpace(bug.OpenedBy); o != "" {
			return o
		}
	}
	return s.currentAccount()
}

// TransitionBug uses ZenTao 20.4's exact built-in function names: confirm (not confirmBug),
// assignTo, resolve, close, activate, and edit?comment=true.
func (s *Service) TransitionBug(ctx context.Context, in BugTransitionInput) (map[string]any, *zentao.APIError) {
	if in.ID <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "Bug ID 无效")
	}
	params := []zentao.QueryParam{{Key: "bugID", Value: intStr(in.ID)}}
	form := url.Values{}
	// Always include at least one key so ZenTao's PHP if(!empty($_POST)) branch triggers.
	form.Set("comment", in.Comment)
	action := strings.ToLower(strings.TrimSpace(in.Action))

	switch action {
	case "confirm":
		if assignedTo := s.resolveBugAssignee(ctx, in.ID, in.AssignedTo); assignedTo != "" {
			form.Set("assignedTo", assignedTo)
		}
		if in.Pri > 0 {
			form.Set("pri", intStr(in.Pri))
		}
		if _, err := s.client.PagePost(ctx, "bug", "confirm", params, form); err != nil {
			return nil, err
		}
	case "assign":
		if strings.TrimSpace(in.AssignedTo) == "" {
			return nil, zentao.NewError(zentao.ErrInvalidParams, "指派操作必须提供 assignedTo")
		}
		form.Set("assignedTo", strings.TrimSpace(in.AssignedTo))
		if _, err := s.client.PagePost(ctx, "bug", "assignTo", params, form); err != nil {
			return nil, err
		}
	case "resolve":
		resolution := strings.TrimSpace(in.Resolution)
		if resolution == "" {
			resolution = "fixed"
		}
		form.Set("resolution", resolution)
		form.Set("resolvedBuild", nonEmptyStr(in.ResolvedBuild, "trunk"))
		form.Set("resolvedDate", nonEmptyStr(in.ResolvedDate, time.Now().Format("2006-01-02")))
		if assignedTo := s.resolveBugAssignee(ctx, in.ID, in.AssignedTo); assignedTo != "" {
			form.Set("assignedTo", assignedTo)
		}
		if _, err := s.client.PagePost(ctx, "bug", "resolve", params, form); err != nil {
			return nil, err
		}
	case "close":
		if _, err := s.client.PagePost(ctx, "bug", "close", params, form); err != nil {
			return nil, err
		}
	case "activate":
		if assignedTo := s.resolveBugAssignee(ctx, in.ID, in.AssignedTo); assignedTo != "" {
			form.Set("assignedTo", assignedTo)
		}
		if _, err := s.client.PagePost(ctx, "bug", "activate", params, form); err != nil {
			return nil, err
		}
	case "comment":
		if strings.TrimSpace(in.Comment) == "" {
			return nil, zentao.NewError(zentao.ErrInvalidParams, "备注内容不能为空")
		}
		commentParams := append(params, zentao.QueryParam{Key: "comment", Value: "true"})
		if _, err := s.client.PagePost(ctx, "bug", "edit", commentParams, form); err != nil {
			return nil, err
		}
	default:
		return nil, zentao.NewError(zentao.ErrInvalidParams, "不支持的 Bug 流转动作: "+action)
	}
	return map[string]any{"success": true, "id": in.ID, "action": action}, nil
}

func (s *Service) DeleteBug(ctx context.Context, id int) (map[string]any, *zentao.APIError) {
	if id <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "Bug ID 无效")
	}
	if _, err := s.client.RestRequest(ctx, http.MethodDelete, fmt.Sprintf("/bugs/%d", id), nil); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": id, "message": "Bug 已删除"}, nil
}
