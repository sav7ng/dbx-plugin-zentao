package service

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/zentao"
)

type StoryFilter struct {
	ProductID   int    `json:"productId"`
	ProjectID   int    `json:"projectId"`
	ExecutionID int    `json:"executionId"`
	Status      string `json:"status"`
	Stage       string `json:"stage"`
	AssignedTo  string `json:"assignedTo"`
	Keyword     string `json:"keyword"`
	Page        int    `json:"page"`
	Limit       int    `json:"limit"`
}

type StoryCreateInput struct {
	Product    int     `json:"product"`
	Title      string  `json:"title"`
	Spec       string  `json:"spec"`
	Verify     string  `json:"verify"`
	Pri        int     `json:"pri"`
	Category   string  `json:"category"`
	Source     string  `json:"source"`
	SourceNote string  `json:"sourceNote"`
	Estimate   float64 `json:"estimate"`
	Keywords   string  `json:"keywords"`
}

type StoryUpdateInput struct {
	ID         int     `json:"id"`
	Title      string  `json:"title"`
	Spec       string  `json:"spec"`
	Verify     string  `json:"verify"`
	Module     int     `json:"module"`
	Source     string  `json:"source"`
	SourceNote string  `json:"sourceNote"`
	Pri        int     `json:"pri"`
	Category   string  `json:"category"`
	Estimate   float64 `json:"estimate"`
	Keywords   string  `json:"keywords"`
}

type StoryTransitionInput struct {
	ID           int    `json:"id"`
	Action       string `json:"action"` // review | assign | close | activate | comment
	Result       string `json:"result"` // pass | revert | clarify | reject (for review)
	AssignedTo   string `json:"assignedTo"`
	ClosedReason string `json:"closedReason"`
	Comment      string `json:"comment"`
}

type rawStory struct {
	ID         zentao.FlexInt    `json:"id"`
	Product    zentao.FlexInt    `json:"product"`
	Module     zentao.FlexInt    `json:"module"`
	Plan       zentao.FlexString `json:"plan"`
	Title      zentao.FlexString `json:"title"`
	Spec       zentao.FlexString `json:"spec"`
	Verify     zentao.FlexString `json:"verify"`
	Status     zentao.FlexString `json:"status"`
	Stage      zentao.FlexString `json:"stage"`
	Category   zentao.FlexString `json:"category"`
	Pri        zentao.FlexInt    `json:"pri"`
	Estimate   zentao.FlexFloat  `json:"estimate"`
	Source     zentao.FlexString `json:"source"`
	SourceNote zentao.FlexString `json:"sourceNote"`
	Keywords   zentao.FlexString `json:"keywords"`
	Version    zentao.FlexInt    `json:"version"`
	OpenedBy   zentao.FlexUser   `json:"openedBy"`
	OpenedDate zentao.FlexString `json:"openedDate"`
	AssignedTo zentao.FlexUser   `json:"assignedTo"`
}

func (s *Service) convertStory(r rawStory) zentao.Story {
	return zentao.Story{
		ID:           int(r.ID),
		Product:      int(r.Product),
		Module:       int(r.Module),
		Plan:         string(r.Plan),
		Title:        string(r.Title),
		Spec:         string(r.Spec),
		Verify:       string(r.Verify),
		Status:       string(r.Status),
		Stage:        string(r.Stage),
		Category:     string(r.Category),
		Pri:          int(r.Pri),
		Estimate:     float64(r.Estimate),
		Source:       string(r.Source),
		SourceNote:   string(r.SourceNote),
		Keywords:     string(r.Keywords),
		Version:      int(r.Version),
		OpenedBy:     s.displayUser(r.OpenedBy.Account, r.OpenedBy.Realname),
		OpenedDate:   string(r.OpenedDate),
		AssignedTo:   r.AssignedTo.Account,
		AssignedName: s.displayUser(r.AssignedTo.Account, r.AssignedTo.Realname),
	}
}

func (s *Service) ListProducts(ctx context.Context) ([]zentao.Product, *zentao.APIError) {
	body, err := s.client.RestRequest(ctx, http.MethodGet, "/products", nil)
	if err != nil {
		return nil, err
	}
	var raw struct {
		Products json.RawMessage `json:"products"`
	}
	if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr != nil {
		return nil, zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析产品列表失败", unmarshalErr.Error())
	}
	type rawProduct struct {
		ID            zentao.FlexInt    `json:"id"`
		Name          zentao.FlexString `json:"name"`
		Code          zentao.FlexString `json:"code"`
		Status        zentao.FlexString `json:"status"`
		Type          zentao.FlexString `json:"type"`
		Desc          zentao.FlexString `json:"desc"`
		PO            zentao.FlexUser   `json:"PO"`
		QD            zentao.FlexUser   `json:"QD"`
		RD            zentao.FlexUser   `json:"RD"`
		ActiveStories zentao.FlexInt    `json:"activeStories"`
		ActiveBugs    zentao.FlexInt    `json:"activeBugs"`
	}
	list := zentao.DecodeFlexibleList[rawProduct](raw.Products)
	out := make([]zentao.Product, 0, len(list))
	for _, p := range list {
		out = append(out, zentao.Product{
			ID:            int(p.ID),
			Name:          string(p.Name),
			Code:          string(p.Code),
			Status:        string(p.Status),
			Type:          string(p.Type),
			Desc:          string(p.Desc),
			PO:            s.displayUser(p.PO.Account, p.PO.Realname),
			QD:            s.displayUser(p.QD.Account, p.QD.Realname),
			RD:            s.displayUser(p.RD.Account, p.RD.Realname),
			ActiveStories: int(p.ActiveStories),
			ActiveBugs:    int(p.ActiveBugs),
		})
	}
	return out, nil
}

func (s *Service) ListProductPlans(ctx context.Context, productID int) ([]zentao.ProductPlan, *zentao.APIError) {
	if productID <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "productId 无效")
	}
	body, err := s.client.RestRequest(ctx, http.MethodGet, fmt.Sprintf("/products/%d/plans", productID), nil)
	if err != nil {
		return nil, err
	}
	var raw struct {
		Plans json.RawMessage `json:"plans"`
	}
	if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr != nil {
		return nil, zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析产品计划失败", unmarshalErr.Error())
	}
	type rawPlan struct {
		ID      zentao.FlexInt    `json:"id"`
		Product zentao.FlexInt    `json:"product"`
		Title   zentao.FlexString `json:"title"`
		Begin   zentao.FlexString `json:"begin"`
		End     zentao.FlexString `json:"end"`
		Desc    zentao.FlexString `json:"desc"`
		Parent  zentao.FlexInt    `json:"parent"`
	}
	list := zentao.DecodeFlexibleList[rawPlan](raw.Plans)
	out := make([]zentao.ProductPlan, 0, len(list))
	for _, p := range list {
		out = append(out, zentao.ProductPlan{
			ID:      int(p.ID),
			Product: int(p.Product),
			Title:   string(p.Title),
			Begin:   string(p.Begin),
			End:     string(p.End),
			Desc:    string(p.Desc),
			Parent:  int(p.Parent),
		})
	}
	return out, nil
}

func (s *Service) ListStories(ctx context.Context, filter StoryFilter) (zentao.PagedResult[zentao.Story], *zentao.APIError) {
	var path string
	switch {
	case filter.ExecutionID > 0:
		path = fmt.Sprintf("/executions/%d/stories", filter.ExecutionID)
	case filter.ProjectID > 0:
		path = fmt.Sprintf("/projects/%d/stories", filter.ProjectID)
	case filter.ProductID > 0:
		path = fmt.Sprintf("/products/%d/stories", filter.ProductID)
	default:
		return zentao.PagedResult[zentao.Story]{Items: []zentao.Story{}}, zentao.NewError(zentao.ErrInvalidParams, "请提供 productId、projectId 或 executionId")
	}
	body, err := s.client.RestRequest(ctx, http.MethodGet, path, nil)
	if err != nil {
		return zentao.PagedResult[zentao.Story]{Items: []zentao.Story{}}, err
	}
	var raw struct {
		Stories json.RawMessage `json:"stories"`
	}
	if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr != nil {
		return zentao.PagedResult[zentao.Story]{Items: []zentao.Story{}}, zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析需求列表失败", unmarshalErr.Error())
	}
	list := zentao.DecodeFlexibleList[rawStory](raw.Stories)
	filtered := make([]zentao.Story, 0, len(list))
	for _, r := range list {
		item := s.convertStory(r)
		if filter.Status != "" && filter.Status != "all" && !strings.EqualFold(item.Status, filter.Status) {
			continue
		}
		if filter.Stage != "" && filter.Stage != "all" && !strings.EqualFold(item.Stage, filter.Stage) {
			continue
		}
		if filter.AssignedTo != "" && !strings.EqualFold(item.AssignedTo, filter.AssignedTo) {
			continue
		}
		if !matchesKeyword(filter.Keyword, item.Title, item.Spec, item.Keywords, intStr(item.ID)) {
			continue
		}
		filtered = append(filtered, item)
	}
	return paginateSlice(filtered, filter.Page, filter.Limit), nil
}

func (s *Service) GetStory(ctx context.Context, id int) (*zentao.Story, *zentao.APIError) {
	if id <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "需求 ID 无效")
	}
	var story zentao.Story
	haveStory := false

	body, restErr := s.client.RestRequest(ctx, http.MethodGet, fmt.Sprintf("/stories/%d", id), nil)
	if restErr == nil {
		var raw rawStory
		if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr == nil && int(raw.ID) > 0 {
			story = s.convertStory(raw)
			haveStory = true
		} else if unmarshalErr != nil {
			restErr = zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析需求详情失败", unmarshalErr.Error())
		}
	}

	// Enrich from built-in JSON (and fall back to it completely when REST v1 fails or returns HTML).
	data, pageErr := s.client.PageGet(ctx, "story", "view", []zentao.QueryParam{{Key: "storyID", Value: intStr(id)}})
	if pageErr == nil {
		var p struct {
			Actions json.RawMessage `json:"actions"`
			Users   json.RawMessage `json:"users"`
			Story   rawStory        `json:"story"`
		}
		if json.Unmarshal(data, &p) == nil {
			s.mergeUserMap(zentao.DecodeStringMap(p.Users))
			if !haveStory && int(p.Story.ID) > 0 {
				story = s.convertStory(p.Story)
				haveStory = true
			}
			story.Actions = decodeActions(p.Actions)
		}
	}

	if !haveStory {
		if restErr != nil {
			return nil, restErr
		}
		if pageErr != nil {
			return nil, pageErr
		}
		return nil, zentao.NewError(zentao.ErrUpstream, "未能获取需求详情")
	}
	return &story, nil
}

func (s *Service) CreateStory(ctx context.Context, in StoryCreateInput) (*zentao.Story, *zentao.APIError) {
	if in.Product <= 0 || strings.TrimSpace(in.Title) == "" {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "product 和 title 为必填项")
	}
	pri := in.Pri
	if pri <= 0 {
		pri = 3
	}
	cat := strings.TrimSpace(in.Category)
	if cat == "" {
		cat = "feature"
	}
	payload := map[string]any{
		"product":  in.Product,
		"title":    strings.TrimSpace(in.Title),
		"pri":      pri,
		"category": cat,
	}
	if in.Spec != "" {
		payload["spec"] = in.Spec
	}
	if in.Verify != "" {
		payload["verify"] = in.Verify
	}
	if in.Source != "" {
		payload["source"] = in.Source
	}
	if in.SourceNote != "" {
		payload["sourceNote"] = in.SourceNote
	}
	if in.Estimate > 0 {
		payload["estimate"] = in.Estimate
	}
	if in.Keywords != "" {
		payload["keywords"] = in.Keywords
	}
	body, err := s.client.RestRequest(ctx, http.MethodPost, "/stories", payload)
	if err != nil {
		return nil, err
	}
	var raw rawStory
	if json.Unmarshal(body, &raw) == nil && raw.ID > 0 {
		st := s.convertStory(raw)
		return &st, nil
	}
	return &zentao.Story{Product: in.Product, Title: in.Title, Pri: pri, Category: cat}, nil
}

func (s *Service) UpdateStory(ctx context.Context, in StoryUpdateInput) (map[string]any, *zentao.APIError) {
	if in.ID <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "需求 ID 无效")
	}
	// If title/spec/verify provided, call POST /stories/:id/change per ZenTao 20.4 contract.
	if in.Title != "" || in.Spec != "" || in.Verify != "" {
		changeBody := map[string]any{}
		if in.Title != "" {
			changeBody["title"] = strings.TrimSpace(in.Title)
		}
		if in.Spec != "" {
			changeBody["spec"] = in.Spec
		}
		if in.Verify != "" {
			changeBody["verify"] = in.Verify
		}
		if _, err := s.client.RestRequest(ctx, http.MethodPost, fmt.Sprintf("/stories/%d/change", in.ID), changeBody); err != nil {
			return nil, err
		}
	}
	other := map[string]any{}
	if in.Module > 0 {
		other["module"] = in.Module
	}
	if in.Source != "" {
		other["source"] = in.Source
	}
	if in.SourceNote != "" {
		other["sourceNote"] = in.SourceNote
	}
	if in.Pri > 0 {
		other["pri"] = in.Pri
	}
	if in.Category != "" {
		other["category"] = in.Category
	}
	if in.Estimate > 0 {
		other["estimate"] = in.Estimate
	}
	if in.Keywords != "" {
		other["keywords"] = in.Keywords
	}
	if len(other) > 0 {
		if _, err := s.client.RestRequest(ctx, http.MethodPut, fmt.Sprintf("/stories/%d", in.ID), other); err != nil {
			return nil, err
		}
	}
	return map[string]any{"success": true, "id": in.ID, "message": "需求已更新"}, nil
}

func (s *Service) resolveStoryAssignee(ctx context.Context, storyID int, explicit string) string {
	if trimmed := strings.TrimSpace(explicit); trimmed != "" {
		return trimmed
	}
	if st, err := s.GetStory(ctx, storyID); err == nil && st != nil {
		if a := strings.TrimSpace(st.AssignedTo); a != "" && !strings.EqualFold(a, "closed") {
			return a
		}
	}
	return s.currentAccount()
}

func (s *Service) TransitionStory(ctx context.Context, in StoryTransitionInput) (map[string]any, *zentao.APIError) {
	if in.ID <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "需求 ID 无效")
	}
	params := []zentao.QueryParam{{Key: "storyID", Value: intStr(in.ID)}}
	form := url.Values{}
	// Always include at least one key so ZenTao's PHP if(!empty($_POST)) branch triggers.
	form.Set("comment", in.Comment)
	action := strings.ToLower(strings.TrimSpace(in.Action))
	switch action {
	case "review":
		result := strings.TrimSpace(in.Result)
		if result == "" {
			result = "pass"
		}
		form.Set("result", result)
		if !strings.EqualFold(result, "reject") {
			if assignedTo := s.resolveStoryAssignee(ctx, in.ID, in.AssignedTo); assignedTo != "" {
				form.Set("assignedTo", assignedTo)
			}
		} else if strings.TrimSpace(in.AssignedTo) != "" {
			form.Set("assignedTo", strings.TrimSpace(in.AssignedTo))
		}
		if in.ClosedReason != "" {
			form.Set("closedReason", in.ClosedReason)
		}
		if _, err := s.client.PagePost(ctx, "story", "review", params, form); err != nil {
			return nil, err
		}
	case "assign":
		if strings.TrimSpace(in.AssignedTo) == "" {
			return nil, zentao.NewError(zentao.ErrInvalidParams, "指派操作必须提供 assignedTo")
		}
		form.Set("assignedTo", strings.TrimSpace(in.AssignedTo))
		if _, err := s.client.PagePost(ctx, "story", "assignTo", params, form); err != nil {
			return nil, err
		}
	case "close":
		reason := strings.TrimSpace(in.ClosedReason)
		if reason == "" {
			reason = "done"
		}
		form.Set("closedReason", reason)
		if _, err := s.client.PagePost(ctx, "story", "close", params, form); err != nil {
			return nil, err
		}
	case "activate":
		if assignedTo := s.resolveStoryAssignee(ctx, in.ID, in.AssignedTo); assignedTo != "" {
			form.Set("assignedTo", assignedTo)
		}
		if _, err := s.client.PagePost(ctx, "story", "activate", params, form); err != nil {
			return nil, err
		}
	case "comment":
		if strings.TrimSpace(in.Comment) == "" {
			return nil, zentao.NewError(zentao.ErrInvalidParams, "备注内容不能为空")
		}
		if _, err := s.client.PagePost(ctx, "story", "edit", params, form); err != nil {
			return nil, err
		}
	default:
		return nil, zentao.NewError(zentao.ErrInvalidParams, "不支持的需求流转动作: "+action)
	}
	return map[string]any{"success": true, "id": in.ID, "action": action}, nil
}

func (s *Service) DeleteStory(ctx context.Context, id int) (map[string]any, *zentao.APIError) {
	if id <= 0 {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "需求 ID 无效")
	}
	if _, err := s.client.RestRequest(ctx, http.MethodDelete, fmt.Sprintf("/stories/%d", id), nil); err != nil {
		return nil, err
	}
	return map[string]any{"success": true, "id": id, "message": "需求已删除"}, nil
}
