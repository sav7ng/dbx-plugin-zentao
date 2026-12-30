package service

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"

	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/zentao"
)

// Service orchestrates ZenTao's dual-API client into normalized operations for
// both the Workbench RPC layer and the MCP tool bridge.
type Service struct {
	client *zentao.Client

	mu       sync.RWMutex
	profile  *zentao.UserProfile
	userName map[string]string
}

func New(client *zentao.Client) *Service {
	return &Service{
		client:   client,
		userName: map[string]string{},
	}
}

func (s *Service) Client() *zentao.Client {
	return s.client
}

// Connect authenticates the REST v1 channel (required unless only page cookie is provided)
// and attempts the Built-in JSON Page channel with graceful REST-only degradation.
func (s *Service) Connect(ctx context.Context) (zentao.ChannelStatus, *zentao.APIError) {
	profile, restErr := s.fetchProfile(ctx)
	pageErr := s.client.EnsurePageSession(ctx)

	if restErr != nil && pageErr != nil {
		return s.client.StatusSnapshot(nil), restErr
	}
	if restErr == nil && profile != nil {
		s.mu.Lock()
		s.profile = profile
		if profile.Account != "" && profile.Realname != "" {
			s.userName[profile.Account] = profile.Realname
		}
		s.mu.Unlock()
	} else if profile == nil && pageErr == nil {
		// Fall back to my/index profile when using browser session cookie without REST token.
		if p, err := s.fetchProfileFromPage(ctx); err == nil && p != nil {
			s.mu.Lock()
			s.profile = p
			s.mu.Unlock()
			profile = p
		}
	}

	// Best-effort preload user directory for account -> realname display.
	if users, err := s.ListUsers(ctx, 1, 200); err == nil {
		s.cacheUserNames(users.Items)
	}

	return s.client.StatusSnapshot(profile), nil
}

// Relogin forces refresh of both channels.
func (s *Service) Relogin(ctx context.Context) (zentao.ChannelStatus, *zentao.APIError) {
	s.client.InvalidateToken()
	s.client.InvalidatePageSession()
	return s.Connect(ctx)
}

func (s *Service) Status() zentao.ChannelStatus {
	s.mu.RLock()
	p := s.profile
	s.mu.RUnlock()
	return s.client.StatusSnapshot(p)
}

func (s *Service) Profile(ctx context.Context) (*zentao.UserProfile, *zentao.APIError) {
	if p, err := s.fetchProfile(ctx); err == nil && p != nil {
		s.mu.Lock()
		s.profile = p
		s.mu.Unlock()
		return p, nil
	}
	p, err := s.fetchProfileFromPage(ctx)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	s.profile = p
	s.mu.Unlock()
	return p, nil
}

func (s *Service) fetchProfile(ctx context.Context) (*zentao.UserProfile, *zentao.APIError) {
	body, err := s.client.RestRequest(ctx, http.MethodGet, "/user", nil)
	if err != nil {
		return nil, err
	}
	var raw struct {
		Profile struct {
			ID       zentao.FlexInt    `json:"id"`
			Account  zentao.FlexString `json:"account"`
			Realname zentao.FlexString `json:"realname"`
			Role     zentao.FlexLabel  `json:"role"`
			Dept     zentao.FlexInt    `json:"dept"`
			Email    zentao.FlexString `json:"email"`
			Admin    zentao.FlexBool   `json:"admin"`
			View     json.RawMessage   `json:"view"`
		} `json:"profile"`
		ID       zentao.FlexInt    `json:"id"`
		Account  zentao.FlexString `json:"account"`
		Realname zentao.FlexString `json:"realname"`
		Role     zentao.FlexLabel  `json:"role"`
		Dept     zentao.FlexInt    `json:"dept"`
		Email    zentao.FlexString `json:"email"`
		Admin    zentao.FlexBool   `json:"admin"`
		View     json.RawMessage   `json:"view"`
	}
	if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr != nil {
		return nil, zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析用户信息失败", unmarshalErr.Error())
	}
	if raw.Profile.Account != "" {
		return &zentao.UserProfile{
			ID:       int(raw.Profile.ID),
			Account:  string(raw.Profile.Account),
			Realname: string(raw.Profile.Realname),
			Role:     string(raw.Profile.Role),
			Dept:     int(raw.Profile.Dept),
			Email:    string(raw.Profile.Email),
			Admin:    bool(raw.Profile.Admin),
			View:     zentao.DecodeStringMap(raw.Profile.View),
		}, nil
	}
	return &zentao.UserProfile{
		ID:       int(raw.ID),
		Account:  string(raw.Account),
		Realname: string(raw.Realname),
		Role:     string(raw.Role),
		Dept:     int(raw.Dept),
		Email:    string(raw.Email),
		Admin:    bool(raw.Admin),
		View:     zentao.DecodeStringMap(raw.View),
	}, nil
}

func (s *Service) fetchProfileFromPage(ctx context.Context) (*zentao.UserProfile, *zentao.APIError) {
	data, err := s.client.PageGet(ctx, "my", "profile", nil)
	if err != nil {
		return nil, err
	}
	var raw struct {
		User struct {
			ID       zentao.FlexInt    `json:"id"`
			Account  zentao.FlexString `json:"account"`
			Realname zentao.FlexString `json:"realname"`
			Role     zentao.FlexLabel  `json:"role"`
			Dept     zentao.FlexInt    `json:"dept"`
			Email    zentao.FlexString `json:"email"`
		} `json:"user"`
	}
	if unmarshalErr := json.Unmarshal(data, &raw); unmarshalErr != nil {
		return nil, zentao.NewErrorWithDetail(zentao.ErrPageAPI, "解析我的信息失败", unmarshalErr.Error())
	}
	return &zentao.UserProfile{
		ID:       int(raw.User.ID),
		Account:  string(raw.User.Account),
		Realname: string(raw.User.Realname),
		Role:     string(raw.User.Role),
		Dept:     int(raw.User.Dept),
		Email:    string(raw.User.Email),
	}, nil
}

func (s *Service) ListUsers(ctx context.Context, page, limit int) (zentao.PagedResult[zentao.UserSummary], *zentao.APIError) {
	if page <= 0 {
		page = 1
	}
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	path := fmt.Sprintf("/users?page=%d&limit=%d", page, limit)
	body, err := s.client.RestRequest(ctx, http.MethodGet, path, nil)
	if err == nil {
		var raw struct {
			Page  zentao.FlexInt  `json:"page"`
			Total zentao.FlexInt  `json:"total"`
			Limit zentao.FlexInt  `json:"limit"`
			Users json.RawMessage `json:"users"`
		}
		if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr == nil {
			type rawUser struct {
				ID       zentao.FlexInt    `json:"id"`
				Account  zentao.FlexString `json:"account"`
				Realname zentao.FlexString `json:"realname"`
				Role     zentao.FlexLabel  `json:"role"`
				Dept     zentao.FlexInt    `json:"dept"`
				Email    zentao.FlexString `json:"email"`
			}
			list := zentao.DecodeFlexibleList[rawUser](raw.Users)
			if len(list) > 0 {
				items := make([]zentao.UserSummary, 0, len(list))
				for _, u := range list {
					items = append(items, zentao.UserSummary{
						ID:       int(u.ID),
						Account:  string(u.Account),
						Realname: string(u.Realname),
						Role:     string(u.Role),
						Dept:     int(u.Dept),
						Email:    string(u.Email),
					})
				}
				s.cacheUserNames(items)
				total := int(raw.Total)
				if total == 0 {
					total = len(items)
				}
				return zentao.PagedResult[zentao.UserSummary]{
					Items: items,
					Total: total,
					Page:  page,
					Limit: limit,
				}, nil
			}
		}
	}

	// Fallback for non-admin accounts lacking company-browse privilege:
	// built-in JSON m=my&f=work and m=my&f=todo always return a users account->realname map.
	if fallbackUsers := s.fetchUsersFromPage(ctx); len(fallbackUsers) > 0 {
		return zentao.PagedResult[zentao.UserSummary]{
			Items: fallbackUsers,
			Total: len(fallbackUsers),
			Page:  1,
			Limit: len(fallbackUsers),
		}, nil
	}
	if err != nil {
		return zentao.PagedResult[zentao.UserSummary]{Items: []zentao.UserSummary{}}, err
	}
	return zentao.PagedResult[zentao.UserSummary]{Items: []zentao.UserSummary{}, Page: page, Limit: limit}, nil
}

func (s *Service) fetchUsersFromPage(ctx context.Context) []zentao.UserSummary {
	sources := []struct {
		module string
		fn     string
		params []zentao.QueryParam
	}{
		{
			module: "my",
			fn:     "work",
			params: []zentao.QueryParam{
				{Key: "mode", Value: "task"},
				{Key: "type", Value: "assignedTo"},
				{Key: "param", Value: "0"},
				{Key: "orderBy", Value: "id_desc"},
				{Key: "recTotal", Value: "0"},
				{Key: "recPerPage", Value: "1"},
				{Key: "pageID", Value: "1"},
			},
		},
		{
			module: "my",
			fn:     "todo",
			params: []zentao.QueryParam{
				{Key: "type", Value: "all"},
			},
		},
	}
	for _, src := range sources {
		data, err := s.client.PageGet(ctx, src.module, src.fn, src.params)
		if err != nil {
			continue
		}
		var raw struct {
			Users json.RawMessage `json:"users"`
		}
		if json.Unmarshal(data, &raw) != nil {
			continue
		}
		m := zentao.DecodeStringMap(raw.Users)
		if len(m) == 0 {
			continue
		}
		s.mergeUserMap(m)
		items := make([]zentao.UserSummary, 0, len(m))
		for account, realname := range m {
			acc := strings.TrimSpace(account)
			if acc == "" || acc == "closed" {
				continue
			}
			rn := strings.TrimSpace(realname)
			if rn == "" {
				rn = acc
			}
			items = append(items, zentao.UserSummary{Account: acc, Realname: rn})
		}
		sort.Slice(items, func(i, j int) bool {
			return items[i].Account < items[j].Account
		})
		if len(items) > 0 {
			return items
		}
	}
	return nil
}

func (s *Service) ListBuilds(ctx context.Context, projectID, executionID int) ([]zentao.Build, *zentao.APIError) {
	var path string
	switch {
	case executionID > 0:
		path = fmt.Sprintf("/executions/%d/builds", executionID)
	case projectID > 0:
		path = fmt.Sprintf("/projects/%d/builds", projectID)
	default:
		return nil, zentao.NewError(zentao.ErrInvalidParams, "请提供 projectId 或 executionId")
	}
	body, err := s.client.RestRequest(ctx, http.MethodGet, path, nil)
	if err != nil {
		return nil, err
	}
	var raw struct {
		Builds json.RawMessage `json:"builds"`
	}
	if unmarshalErr := json.Unmarshal(body, &raw); unmarshalErr != nil {
		return nil, zentao.NewErrorWithDetail(zentao.ErrUpstream, "解析版本列表失败", unmarshalErr.Error())
	}
	type rawBuild struct {
		ID        zentao.FlexInt    `json:"id"`
		Project   zentao.FlexInt    `json:"project"`
		Execution zentao.FlexInt    `json:"execution"`
		Product   zentao.FlexInt    `json:"product"`
		Name      zentao.FlexString `json:"name"`
		Builder   zentao.FlexUser   `json:"builder"`
		Date      zentao.FlexString `json:"date"`
		SCMPath   zentao.FlexString `json:"scmPath"`
		FilePath  zentao.FlexString `json:"filePath"`
		Desc      zentao.FlexString `json:"desc"`
	}
	list := zentao.DecodeFlexibleList[rawBuild](raw.Builds)
	out := make([]zentao.Build, 0, len(list))
	for _, b := range list {
		out = append(out, zentao.Build{
			ID:        int(b.ID),
			Project:   int(b.Project),
			Execution: int(b.Execution),
			Product:   int(b.Product),
			Name:      string(b.Name),
			Builder:   b.Builder.Display(),
			Date:      string(b.Date),
			SCMPath:   string(b.SCMPath),
			FilePath:  string(b.FilePath),
			Desc:      string(b.Desc),
		})
	}
	return out, nil
}

func (s *Service) cacheUserNames(users []zentao.UserSummary) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, u := range users {
		if u.Account != "" && u.Realname != "" {
			s.userName[u.Account] = u.Realname
		}
	}
}

func (s *Service) mergeUserMap(m map[string]string) {
	if len(m) == 0 {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for k, v := range m {
		if k != "" && v != "" {
			s.userName[k] = v
		}
	}
}

func (s *Service) displayUser(account, fallback string) string {
	if strings.TrimSpace(fallback) != "" {
		return strings.TrimSpace(fallback)
	}
	account = strings.TrimSpace(account)
	if account == "" || account == "0" {
		return ""
	}
	if account == "closed" {
		return "closed"
	}
	s.mu.RLock()
	name := s.userName[account]
	s.mu.RUnlock()
	if name != "" {
		return name
	}
	return account
}

func decodeActions(raw json.RawMessage) []zentao.ActionRecord {
	type rawAction struct {
		ID      zentao.FlexInt    `json:"id"`
		Actor   zentao.FlexUser   `json:"actor"`
		Action  zentao.FlexString `json:"action"`
		Date    zentao.FlexString `json:"date"`
		Comment zentao.FlexString `json:"comment"`
	}
	list := zentao.DecodeFlexibleList[rawAction](raw)
	out := make([]zentao.ActionRecord, 0, len(list))
	for _, a := range list {
		out = append(out, zentao.ActionRecord{
			ID:      int(a.ID),
			Actor:   a.Actor.Display(),
			Action:  string(a.Action),
			Date:    string(a.Date),
			Comment: string(a.Comment),
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out
}

func paginateSlice[T any](items []T, page, limit int) zentao.PagedResult[T] {
	if page <= 0 {
		page = 1
	}
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	total := len(items)
	start := (page - 1) * limit
	if start >= total {
		return zentao.PagedResult[T]{Items: []T{}, Total: total, Page: page, Limit: limit}
	}
	end := start + limit
	if end > total {
		end = total
	}
	return zentao.PagedResult[T]{Items: items[start:end], Total: total, Page: page, Limit: limit}
}

func matchesKeyword(keyword string, fields ...string) bool {
	kw := strings.ToLower(strings.TrimSpace(keyword))
	if kw == "" {
		return true
	}
	for _, f := range fields {
		if strings.Contains(strings.ToLower(f), kw) {
			return true
		}
	}
	return false
}

func intStr(v int) string {
	return strconv.Itoa(v)
}

func floatStr(v float64) string {
	return strconv.FormatFloat(v, 'f', -1, 64)
}

func parseCommaIntList(s string) []int {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	seen := map[int]bool{}
	out := []int{}
	for _, part := range strings.Split(s, ",") {
		n, err := strconv.Atoi(strings.TrimSpace(part))
		if err == nil && n > 0 && !seen[n] {
			seen[n] = true
			out = append(out, n)
		}
	}
	return out
}

// ImageData represents a validated same-origin ZenTao bitmap encoded for sandbox rendering.
type ImageData struct {
	ContentType string `json:"contentType"`
	DataURL     string `json:"dataUrl"`
}

func (s *Service) FetchImage(ctx context.Context, rawSrc string) (*ImageData, *zentao.APIError) {
	data, contentType, err := s.client.FetchImage(ctx, rawSrc)
	if err != nil {
		return nil, err
	}
	return &ImageData{
		ContentType: contentType,
		DataURL:     "data:" + contentType + ";base64," + base64.StdEncoding.EncodeToString(data),
	}, nil
}
