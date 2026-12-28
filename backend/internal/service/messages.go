package service

import (
	"bytes"
	"context"
	"encoding/json"
	"html"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/zentao"
)

type MessageFilter struct {
	Tab        string `json:"tab"`
	ObjectType string `json:"objectType"`
	Keyword    string `json:"keyword"`
	Limit      int    `json:"limit"`
}

type MessageReadInput struct {
	ID     int  `json:"id"`
	All    bool `json:"all"`
	Unread bool `json:"unread"`
}

type MessageDeleteInput struct {
	ID    int    `json:"id"`
	Scope string `json:"scope"` // single | allread | all
}

type rawMessage struct {
	ID          zentao.FlexInt    `json:"id"`
	ObjectType  zentao.FlexString `json:"objectType"`
	ObjectID    zentao.FlexInt    `json:"objectID"`
	Action      zentao.FlexInt    `json:"action"`
	ToList      zentao.FlexString `json:"toList"`
	CCList      zentao.FlexString `json:"ccList"`
	Subject     zentao.FlexString `json:"subject"`
	Data        zentao.FlexString `json:"data"`
	CreatedBy   zentao.FlexUser   `json:"createdBy"`
	CreatedDate zentao.FlexString `json:"createdDate"`
	SendTime    zentao.FlexString `json:"sendTime"`
	Status      zentao.FlexString `json:"status"`
	FailReason  zentao.FlexString `json:"failReason"`
	ShowTime    zentao.FlexString `json:"showTime"`
}

var (
	reAnchorTag      = regexp.MustCompile(`(?is)<a\b([^>]*)>(.*?)</a>`)
	reAttrDataURL    = regexp.MustCompile(`(?is)\bdata-url\s*=\s*["']([^"']+)["']`)
	reAttrHref       = regexp.MustCompile(`(?is)\bhref\s*=\s*["']([^"']+)["']`)
	reHTMLTag        = regexp.MustCompile(`(?is)<[^>]+>`)
	reQueryObj       = regexp.MustCompile(`(?i)[?&]m=([a-zA-Z]+)&f=[a-zA-Z]+&(?:[a-zA-Z]*id)=(\d+)`)
	rePathObj        = regexp.MustCompile(`(?i)/([a-zA-Z]+)-[a-zA-Z]+-(\d+)\.`)
	reBracketObjID   = regexp.MustCompile(`\[#(\d+)::`)
	reMultiSpace     = regexp.MustCompile(`\s+`)
)

// UnreadMessageCount calls ZenTao 20.4's lightweight m=message&f=ajaxGetMessage
// endpoint with exact positional ordering.
func (s *Service) UnreadMessageCount(ctx context.Context) (zentao.MessageUnreadCount, *zentao.APIError) {
	params := []zentao.QueryParam{
		{Key: "windowBlur", Value: "0"},
	}
	data, err := s.client.PageGet(ctx, "message", "ajaxGetMessage", params)
	if err != nil {
		return zentao.MessageUnreadCount{}, err
	}
	var raw struct {
		NewCount  zentao.FlexInt `json:"newCount"`
		ShowCount zentao.FlexInt `json:"showCount"`
	}
	if unmarshalErr := json.Unmarshal(data, &raw); unmarshalErr != nil {
		return zentao.MessageUnreadCount{}, zentao.NewErrorWithDetail(zentao.ErrPageAPI, "解析未读消息数量失败", unmarshalErr.Error())
	}
	return zentao.MessageUnreadCount{
		UnreadCount: int(raw.NewCount),
		ShowCount:   int(raw.ShowCount),
	}, nil
}

// ListMessages calls ZenTao 20.4's m=message&f=ajaxGetDropmenu with exact
// positional ordering and parses message HTML safely into structured fields.
func (s *Service) ListMessages(ctx context.Context, filter MessageFilter) (zentao.MessageListResult, *zentao.APIError) {
	tab := strings.ToLower(strings.TrimSpace(filter.Tab))
	if tab != "all" {
		tab = "unread"
	}
	limit := filter.Limit
	if limit <= 0 {
		limit = 200
	} else if limit > 500 {
		limit = 500
	}
	objTypeFilter := strings.ToLower(strings.TrimSpace(filter.ObjectType))
	if objTypeFilter == "all" {
		objTypeFilter = ""
	}

	params := []zentao.QueryParam{
		{Key: "active", Value: tab},
	}
	data, err := s.client.PageGet(ctx, "message", "ajaxGetDropmenu", params)
	if err != nil {
		return zentao.MessageListResult{Active: tab, Groups: []zentao.MessageDateGroup{}}, err
	}

	var raw struct {
		Active         zentao.FlexString `json:"active"`
		UnreadCount    zentao.FlexInt    `json:"unreadCount"`
		UnreadMessages json.RawMessage   `json:"unreadMessages"`
		AllMessages    json.RawMessage   `json:"allMessages"`
	}
	if unmarshalErr := json.Unmarshal(data, &raw); unmarshalErr != nil {
		return zentao.MessageListResult{Active: tab, Groups: []zentao.MessageDateGroup{}},
			zentao.NewErrorWithDetail(zentao.ErrPageAPI, "解析站内消息列表失败", unmarshalErr.Error())
	}

	unreadFallback := countGroupedMessages(raw.UnreadMessages)
	allCount := countGroupedMessages(raw.AllMessages)
	unreadCount := int(raw.UnreadCount)
	if unreadCount == 0 && unreadFallback > 0 {
		unreadCount = unreadFallback
	}

	selectedRaw := raw.UnreadMessages
	fromUnread := true
	if tab == "all" {
		selectedRaw = raw.AllMessages
		fromUnread = false
	}

	groups := []zentao.MessageDateGroup{}
	matchedTotal := 0
	trimmed := bytes.TrimSpace(selectedRaw)
	if len(trimmed) > 0 && trimmed[0] == '{' {
		var byDate map[string]json.RawMessage
		if json.Unmarshal(trimmed, &byDate) == nil {
			dates := make([]string, 0, len(byDate))
			for date := range byDate {
				dates = append(dates, date)
			}
			sort.Slice(dates, func(i, j int) bool {
				return dates[i] > dates[j]
			})

			remaining := limit
			for _, date := range dates {
				list := zentao.DecodeFlexibleList[rawMessage](byDate[date])
				parsed := make([]zentao.MessageItem, 0, len(list))
				for _, r := range list {
					item := s.convertMessage(r, fromUnread)
					if objTypeFilter != "" && strings.ToLower(item.ObjectType) != objTypeFilter {
						continue
					}
					if !matchesKeyword(filter.Keyword, item.Content, item.Subject, item.CreatedByName, item.ObjectType, intStr(item.ObjectID), intStr(item.ID)) {
						continue
					}
					parsed = append(parsed, item)
				}
				if len(parsed) == 0 {
					continue
				}
				sort.Slice(parsed, func(i, j int) bool {
					if parsed[i].CreatedDate != parsed[j].CreatedDate {
						return parsed[i].CreatedDate > parsed[j].CreatedDate
					}
					return parsed[i].ID > parsed[j].ID
				})
				matchedTotal += len(parsed)
				if remaining <= 0 {
					continue
				}
				if len(parsed) > remaining {
					parsed = parsed[:remaining]
				}
				remaining -= len(parsed)
				groups = append(groups, zentao.MessageDateGroup{
					Date:  date,
					Items: parsed,
				})
			}
		}
	}

	return zentao.MessageListResult{
		Active:      tab,
		UnreadCount: unreadCount,
		AllCount:    allCount,
		Total:       matchedTotal,
		Groups:      groups,
	}, nil
}

// MarkMessagesRead marks one message or all messages as read, or marks one message as unread.
func (s *Service) MarkMessagesRead(ctx context.Context, in MessageReadInput) (map[string]any, *zentao.APIError) {
	if in.Unread {
		if in.All || in.ID <= 0 {
			return nil, zentao.NewError(zentao.ErrInvalidParams, "标记未读仅支持指定单条消息 ID")
		}
		params := []zentao.QueryParam{{Key: "messageID", Value: intStr(in.ID)}}
		if _, err := s.client.PageGet(ctx, "message", "ajaxMarkUnread", params); err != nil {
			return nil, err
		}
		return map[string]any{
			"success": true,
			"id":      in.ID,
			"action":  "unread",
			"message": "消息已标记为未读",
		}, nil
	}

	if in.All {
		params := []zentao.QueryParam{{Key: "messageID", Value: "all"}}
		if _, err := s.client.PageGet(ctx, "message", "ajaxMarkRead", params); err != nil {
			return nil, err
		}
		return map[string]any{
			"success": true,
			"all":     true,
			"action":  "read",
			"message": "全部消息已标记为已读",
		}, nil
	}

	if in.ID > 0 {
		params := []zentao.QueryParam{{Key: "messageID", Value: intStr(in.ID)}}
		if _, err := s.client.PageGet(ctx, "message", "ajaxMarkRead", params); err != nil {
			return nil, err
		}
		return map[string]any{
			"success": true,
			"id":      in.ID,
			"action":  "read",
			"message": "消息已标记为已读",
		}, nil
	}

	return nil, zentao.NewError(zentao.ErrInvalidParams, "请提供有效的消息 ID 或设置 all=true")
}

// DeleteMessages deletes one message, all read messages, or all messages.
func (s *Service) DeleteMessages(ctx context.Context, in MessageDeleteInput) (map[string]any, *zentao.APIError) {
	scope := strings.ToLower(strings.TrimSpace(in.Scope))
	if scope == "" && in.ID > 0 {
		scope = "single"
	}

	var target string
	var msg string
	switch scope {
	case "all":
		target = "all"
		msg = "已清空全部消息"
	case "allread":
		target = "allread"
		msg = "已清空全部已读消息"
	case "single":
		if in.ID <= 0 {
			return nil, zentao.NewError(zentao.ErrInvalidParams, "删除单条消息必须提供有效的 ID")
		}
		target = intStr(in.ID)
		msg = "消息已删除"
	default:
		return nil, zentao.NewError(zentao.ErrInvalidParams, "scope 仅支持 single、allread 或 all")
	}

	params := []zentao.QueryParam{{Key: "messageID", Value: target}}
	if _, err := s.client.PageGet(ctx, "message", "ajaxDelete", params); err != nil {
		return nil, err
	}
	return map[string]any{
		"success": true,
		"scope":   scope,
		"id":      in.ID,
		"message": msg,
	}, nil
}

func (s *Service) convertMessage(r rawMessage, fromUnread bool) zentao.MessageItem {
	prefixText, linkText, objType, objID := parseMessageData(string(r.Data))
	if objType == "" {
		rawType := strings.ToLower(strings.TrimSpace(string(r.ObjectType)))
		if rawType != "" && rawType != "message" {
			objType = rawType
		}
	}
	if objID == 0 && int(r.ObjectID) > 0 {
		objID = int(r.ObjectID)
	}

	content := stripMessageHTML(string(r.Data))
	if prefixText != "" && linkText != "" {
		content = prefixText + " " + linkText
	} else if prefixText != "" {
		content = prefixText
	} else if linkText != "" {
		content = linkText
	}

	status := strings.TrimSpace(string(r.Status))
	read := !strings.EqualFold(status, "wait")
	if fromUnread && (status == "" || strings.EqualFold(status, "wait")) {
		read = false
	}

	return zentao.MessageItem{
		ID:            int(r.ID),
		Subject:       strings.TrimSpace(string(r.Subject)),
		Content:       content,
		PrefixText:    prefixText,
		LinkText:      linkText,
		ObjectType:    objType,
		ObjectID:      objID,
		ActionID:      int(r.Action),
		CreatedBy:     r.CreatedBy.Account,
		CreatedByName: s.displayUser(r.CreatedBy.Account, r.CreatedBy.Realname),
		CreatedDate:   strings.TrimSpace(string(r.CreatedDate)),
		ShowTime:      strings.TrimSpace(string(r.ShowTime)),
		Status:        status,
		Read:          read,
	}
}

func countGroupedMessages(raw json.RawMessage) int {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return 0
	}
	var byDate map[string]json.RawMessage
	if json.Unmarshal(trimmed, &byDate) != nil {
		return 0
	}
	total := 0
	for _, listRaw := range byDate {
		list := zentao.DecodeFlexibleList[json.RawMessage](listRaw)
		total += len(list)
	}
	return total
}

func parseMessageData(rawHTML string) (prefixText, linkText, objType string, objID int) {
	loc := reAnchorTag.FindStringSubmatchIndex(rawHTML)
	if loc == nil {
		prefixText = stripMessageHTML(rawHTML)
		return prefixText, "", inferObjectTypeFromText(prefixText), extractBracketID(prefixText)
	}

	prefixText = stripMessageHTML(rawHTML[:loc[0]])
	attrs := rawHTML[loc[2]:loc[3]]
	innerHTML := rawHTML[loc[4]:loc[5]]
	linkText = stripMessageHTML(innerHTML)

	targetURL := ""
	if m := reAttrDataURL.FindStringSubmatch(attrs); len(m) > 1 {
		targetURL = html.UnescapeString(m[1])
	} else if m := reAttrHref.FindStringSubmatch(attrs); len(m) > 1 {
		href := strings.TrimSpace(html.UnescapeString(m[1]))
		if href != "" && href != "#" && href != "###" && !strings.HasPrefix(strings.ToLower(href), "javascript:") {
			targetURL = href
		}
	}

	if targetURL != "" {
		if m := reQueryObj.FindStringSubmatch(targetURL); len(m) > 2 {
			objType = strings.ToLower(m[1])
			objID, _ = strconv.Atoi(m[2])
		} else if m := rePathObj.FindStringSubmatch(targetURL); len(m) > 2 {
			objType = strings.ToLower(m[1])
			objID, _ = strconv.Atoi(m[2])
		}
	}

	if objID == 0 {
		objID = extractBracketID(linkText)
	}
	if objType == "" {
		objType = inferObjectTypeFromText(prefixText)
	}
	return prefixText, linkText, objType, objID
}

func stripMessageHTML(s string) string {
	cleaned := reHTMLTag.ReplaceAllString(s, " ")
	cleaned = html.UnescapeString(cleaned)
	cleaned = reMultiSpace.ReplaceAllString(strings.TrimSpace(cleaned), " ")
	return cleaned
}

func extractBracketID(text string) int {
	if m := reBracketObjID.FindStringSubmatch(text); len(m) > 1 {
		n, _ := strconv.Atoi(m[1])
		return n
	}
	return 0
}

func inferObjectTypeFromText(text string) string {
	lower := strings.ToLower(text)
	switch {
	case strings.Contains(text, "需求") || strings.Contains(lower, "story"):
		return "story"
	case strings.Contains(text, "任务") || strings.Contains(lower, "task"):
		return "task"
	case strings.Contains(lower, "bug"):
		return "bug"
	case strings.Contains(text, "待办") || strings.Contains(lower, "todo"):
		return "todo"
	default:
		return ""
	}
}
