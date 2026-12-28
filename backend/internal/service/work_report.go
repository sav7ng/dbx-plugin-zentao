package service

import (
	"context"
	"fmt"
	"math"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/zentao"
)

type WorkReportFilter struct {
	Period            string `json:"period"`            // today | yesterday | thisWeek | lastWeek | thisMonth | lastMonth
	Mode              string `json:"mode"`              // grouped | daily
	Format            string `json:"format"`            // markdown | plain
	Locale            string `json:"locale"`            // zh-CN | en
	IncludeID         *bool  `json:"includeId"`         // default true
	IncludeHours      *bool  `json:"includeHours"`      // default true
	IncludeStats      *bool  `json:"includeStats"`      // default true
	IncludeInProgress *bool  `json:"includeInProgress"` // default false
	IncludeComments   *bool  `json:"includeComments"`   // default false
	IncludeLinks      *bool  `json:"includeLinks"`      // default false
}

type reportPeriodMeta struct {
	key     string
	titleZh string
	titleEn string
}

var workReportPeriods = map[string]reportPeriodMeta{
	"today":     {key: "today", titleZh: "工作日报（今天）", titleEn: "Daily Report (Today)"},
	"yesterday": {key: "yesterday", titleZh: "昨日工作日报", titleEn: "Daily Report (Yesterday)"},
	"thisweek":  {key: "thisWeek", titleZh: "工作周报（本周）", titleEn: "Weekly Report (This Week)"},
	"lastweek":  {key: "lastWeek", titleZh: "上周工作周报", titleEn: "Weekly Report (Last Week)"},
	"thismonth": {key: "thisMonth", titleZh: "工作月报（本月）", titleEn: "Monthly Report (This Month)"},
	"lastmonth": {key: "lastMonth", titleZh: "上月工作月报", titleEn: "Monthly Report (Last Month)"},
}

func boolOpt(p *bool, fallback bool) bool {
	if p == nil {
		return fallback
	}
	return *p
}

// GenerateWorkReport aggregates ZenTao activity dynamics for a period (daily,
// weekly, monthly, or last month), enriches completed tasks with consumed hours
// from assigned work, and renders a ready-to-paste report alongside structured stats.
func (s *Service) GenerateWorkReport(ctx context.Context, filter WorkReportFilter) (zentao.WorkReportResult, *zentao.APIError) {
	periodKey := strings.ToLower(strings.TrimSpace(filter.Period))
	meta, ok := workReportPeriods[periodKey]
	if !ok {
		meta = workReportPeriods["today"]
	}

	mode := strings.ToLower(strings.TrimSpace(filter.Mode))
	if mode != "daily" {
		mode = "grouped"
	}
	format := strings.ToLower(strings.TrimSpace(filter.Format))
	if format != "plain" {
		format = "markdown"
	}
	isEn := strings.HasPrefix(strings.ToLower(strings.TrimSpace(filter.Locale)), "en")

	includeID := boolOpt(filter.IncludeID, true)
	includeHours := boolOpt(filter.IncludeHours, true)
	includeStats := boolOpt(filter.IncludeStats, true)
	includeInProgress := boolOpt(filter.IncludeInProgress, false)
	includeComments := boolOpt(filter.IncludeComments, false)
	includeLinks := boolOpt(filter.IncludeLinks, false)
	baseURL := s.client.BaseURL()

	today := time.Now().Format("2006-01-02")
	author := ""
	if p := s.Status().Profile; p != nil {
		if strings.TrimSpace(p.Realname) != "" {
			author = strings.TrimSpace(p.Realname)
		} else {
			author = strings.TrimSpace(p.Account)
		}
	}

	dyn, dynErr := s.MyDynamics(ctx, DynamicFilter{Type: meta.key, HideLogin: true})
	if dynErr != nil {
		return zentao.WorkReportResult{
			Period:         meta.key,
			PeriodTitle:    pickLocale(isEn, meta.titleEn, meta.titleZh),
			GeneratedDate:  today,
			Author:         author,
			CompletedTasks: []zentao.WorkReportEntry{},
			ResolvedBugs:   []zentao.WorkReportEntry{},
			ActiveTasks:    []zentao.WorkReportEntry{},
			Stories:        []zentao.WorkReportEntry{},
			Others:         []zentao.WorkReportEntry{},
			InProgressPlan: []zentao.WorkReportEntry{},
			DailyGroups:    []zentao.WorkReportDailyGroup{},
		}, dynErr
	}

	// Best-effort enrich task consumed hours and optional in-progress next steps.
	taskByID := map[int]zentao.Task{}
	var assignedTasks []zentao.Task
	if workRes, err := s.MyAssignedItems(ctx, "task", 100); err == nil {
		if items, ok := workRes["items"].([]zentao.Task); ok {
			assignedTasks = items
			for _, t := range items {
				taskByID[t.ID] = t
			}
		}
	}

	completedTaskMap := map[string]zentao.WorkReportEntry{}
	resolvedBugMap := map[string]zentao.WorkReportEntry{}
	activeTaskMap := map[string]zentao.WorkReportEntry{}
	storyMap := map[string]zentao.WorkReportEntry{}
	otherMap := map[string]zentao.WorkReportEntry{}
	dailyGroups := []zentao.WorkReportDailyGroup{}
	rawCount := 0

	for _, group := range dyn.Groups {
		daySeen := map[string]bool{}
		dayItems := []zentao.WorkReportEntry{}

		for _, item := range group.Items {
			rawCount++
			objType := strings.ToLower(strings.TrimSpace(item.ObjectType))
			act := strings.ToLower(strings.TrimSpace(item.Action))
			if objType == "user" || act == "login" || act == "logout" {
				continue
			}

			objID := item.ObjectID
			if objID <= 0 {
				objID = item.ID
			}
			objKey := objType + ":" + intStr(objID)

			title := strings.TrimSpace(item.ObjectName)
			if title == "" {
				if objType == "task" {
					if known, exists := taskByID[item.ObjectID]; exists && strings.TrimSpace(known.Name) != "" {
						title = strings.TrimSpace(known.Name)
					}
				}
			}
			if title == "" {
				label := item.ObjectLabel
				if label == "" {
					label = objType
				}
				title = fmt.Sprintf("%s #%d", label, objID)
			}

			var consumed float64
			if objType == "task" {
				if known, exists := taskByID[item.ObjectID]; exists {
					consumed = known.Consumed
				}
			}

			entry := zentao.WorkReportEntry{
				ObjectType:  objType,
				ObjectID:    item.ObjectID,
				ObjectLabel: item.ObjectLabel,
				Title:       title,
				ActionLabel: strings.TrimSpace(nonEmptyStr(item.ActionLabel, item.Action)),
				Date:        group.Date,
				Time:        item.Time,
				Consumed:    consumed,
				Comment:     strings.TrimSpace(item.Comment),
				URL:         buildZenTaoObjectURL(baseURL, objType, item.ObjectID, item.ObjectLink),
			}

			dailyKey := group.Date + ":" + objKey + ":" + entry.ActionLabel
			if !daySeen[dailyKey] {
				daySeen[dailyKey] = true
				dayItems = append(dayItems, entry)
			}

			switch objType {
			case "task":
				if isDynamicTaskFinished(act, item.ActionLabel) {
					if _, exists := completedTaskMap[objKey]; !exists {
						completedTaskMap[objKey] = entry
					}
					delete(activeTaskMap, objKey)
				} else if _, done := completedTaskMap[objKey]; !done {
					if _, exists := activeTaskMap[objKey]; !exists {
						activeTaskMap[objKey] = entry
					}
				}
			case "bug":
				if isDynamicBugResolved(act, item.ActionLabel) {
					if _, exists := resolvedBugMap[objKey]; !exists {
						resolvedBugMap[objKey] = entry
					}
				} else if _, done := resolvedBugMap[objKey]; !done {
					if _, exists := otherMap[objKey]; !exists {
						otherMap[objKey] = entry
					}
				}
			case "story":
				if _, exists := storyMap[objKey]; !exists {
					storyMap[objKey] = entry
				}
			default:
				if _, exists := otherMap[objKey]; !exists {
					otherMap[objKey] = entry
				}
			}
		}

		if len(dayItems) > 0 {
			dailyGroups = append(dailyGroups, zentao.WorkReportDailyGroup{
				Date:  group.Date,
				Items: dayItems,
			})
		}
	}

	// For today's daily report, also include assigned tasks whose finishedDate starts with today.
	if meta.key == "today" {
		for _, t := range assignedTasks {
			st := strings.ToLower(t.Status)
			if (st == "done" || st == "closed") && strings.HasPrefix(t.FinishedDate, today) {
				objKey := "task:" + intStr(t.ID)
				if _, exists := completedTaskMap[objKey]; !exists {
					completedTaskMap[objKey] = zentao.WorkReportEntry{
						ObjectType:  "task",
						ObjectID:    t.ID,
						ObjectLabel: pickLocale(isEn, "Task", "任务"),
						Title:       t.Name,
						ActionLabel: pickLocale(isEn, "Finished", "完成了"),
						Date:        today,
						Consumed:    t.Consumed,
						URL:         buildZenTaoObjectURL(baseURL, "task", t.ID, ""),
					}
					delete(activeTaskMap, objKey)
				}
			}
		}
	}

	completedTasks := sortedReportEntries(completedTaskMap)
	resolvedBugs := sortedReportEntries(resolvedBugMap)
	activeTasks := sortedReportEntries(activeTaskMap)
	stories := sortedReportEntries(storyMap)
	others := sortedReportEntries(otherMap)

	var totalConsumed float64
	for _, t := range completedTasks {
		totalConsumed += t.Consumed
	}
	totalConsumed = math.Round(totalConsumed*10) / 10

	inProgressPlan := []zentao.WorkReportEntry{}
	if includeInProgress {
		doing := []zentao.Task{}
		waiting := []zentao.Task{}
		for _, t := range assignedTasks {
			switch strings.ToLower(t.Status) {
			case "doing":
				doing = append(doing, t)
			case "wait":
				waiting = append(waiting, t)
			}
		}
		candidates := doing
		if len(candidates) == 0 {
			candidates = waiting
		}
		if len(candidates) > 8 {
			candidates = candidates[:8]
		}
		for _, t := range candidates {
			inProgressPlan = append(inProgressPlan, zentao.WorkReportEntry{
				ObjectType:  "task",
				ObjectID:    t.ID,
				ObjectLabel: pickLocale(isEn, "Task", "任务"),
				Title:       t.Name,
				ActionLabel: t.Status,
				Consumed:    t.Consumed,
				URL:         buildZenTaoObjectURL(baseURL, "task", t.ID, ""),
			})
		}
	}

	recTotal := dyn.RecTotal
	if recTotal < rawCount {
		recTotal = rawCount
	}

	result := zentao.WorkReportResult{
		Period:        meta.key,
		PeriodTitle:   pickLocale(isEn, meta.titleEn, meta.titleZh),
		GeneratedDate: today,
		Author:        author,
		RawCount:      rawCount,
		RecTotal:      recTotal,
		Stats: zentao.WorkReportStats{
			CompletedTasks:     len(completedTasks),
			ResolvedBugs:       len(resolvedBugs),
			ActiveTasks:        len(activeTasks),
			Stories:            len(stories),
			Others:             len(others),
			TotalConsumedHours: totalConsumed,
		},
		CompletedTasks: completedTasks,
		ResolvedBugs:   resolvedBugs,
		ActiveTasks:    activeTasks,
		Stories:        stories,
		Others:         others,
		InProgressPlan: inProgressPlan,
		DailyGroups:    dailyGroups,
	}

	result.RenderedText = renderWorkReportText(result, mode, format, isEn, includeID, includeHours, includeStats, includeInProgress, includeComments, includeLinks)
	return result, nil
}

func buildZenTaoObjectURL(baseURL, objectType string, id int, objectLink string) string {
	base := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if base == "" || id <= 0 {
		return ""
	}
	raw := strings.TrimSpace(objectLink)
	if raw != "" {
		if strings.HasPrefix(strings.ToLower(raw), "http://") || strings.HasPrefix(strings.ToLower(raw), "https://") {
			return raw
		}
		if strings.HasPrefix(raw, "/") {
			if baseParsed, err := url.Parse(base + "/"); err == nil {
				if ref, err := url.Parse(raw); err == nil {
					return baseParsed.ResolveReference(ref).String()
				}
			}
		}
	}
	ot := strings.ToLower(strings.TrimSpace(objectType))
	switch ot {
	case "task":
		return fmt.Sprintf("%s/index.php?m=task&f=view&taskID=%d", base, id)
	case "bug":
		return fmt.Sprintf("%s/index.php?m=bug&f=view&bugID=%d", base, id)
	case "story":
		return fmt.Sprintf("%s/index.php?m=story&f=view&storyID=%d", base, id)
	case "todo":
		return fmt.Sprintf("%s/index.php?m=todo&f=view&todoID=%d", base, id)
	case "":
		return ""
	default:
		return fmt.Sprintf("%s/index.php?m=%s&f=view&id=%d", base, url.QueryEscape(ot), id)
	}
}

func isDynamicTaskFinished(action, label string) bool {
	return action == "finished" || action == "finish" || action == "closed" ||
		strings.Contains(label, "完成") || strings.Contains(label, "关闭")
}

func isDynamicBugResolved(action, label string) bool {
	return strings.Contains(action, "resolve") || strings.Contains(action, "close") ||
		strings.Contains(label, "解决") || strings.Contains(label, "关闭")
}

func sortedReportEntries(m map[string]zentao.WorkReportEntry) []zentao.WorkReportEntry {
	out := make([]zentao.WorkReportEntry, 0, len(m))
	for _, e := range m {
		out = append(out, e)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Date != out[j].Date {
			return out[i].Date > out[j].Date
		}
		return out[i].ObjectID > out[j].ObjectID
	})
	return out
}

func pickLocale(isEn bool, en, zh string) string {
	if isEn {
		return en
	}
	return zh
}

func formatCompactHours(h float64) string {
	if h <= 0 {
		return ""
	}
	if h == math.Trunc(h) {
		return strconv.Itoa(int(h)) + "h"
	}
	return fmt.Sprintf("%.1fh", h)
}

func renderWorkReportText(
	r zentao.WorkReportResult,
	mode, format string,
	isEn, includeID, includeHours, includeStats, includeInProgress, includeComments, includeLinks bool,
) string {
	isMd := format == "markdown"
	var lines []string

	authorSuffix := ""
	if r.Author != "" {
		if isEn {
			authorSuffix = " (" + r.Author + ")"
		} else {
			authorSuffix = "（" + r.Author + "）"
		}
	}
	if isMd {
		lines = append(lines, fmt.Sprintf("## %s · %s%s", r.PeriodTitle, r.GeneratedDate, authorSuffix))
	} else {
		lines = append(lines, fmt.Sprintf("【%s】%s%s", r.PeriodTitle, r.GeneratedDate, authorSuffix))
	}

	if includeStats {
		var parts []string
		if r.Stats.CompletedTasks > 0 {
			parts = append(parts, pickLocale(isEn, fmt.Sprintf("%d tasks done", r.Stats.CompletedTasks), fmt.Sprintf("完成任务 %d 项", r.Stats.CompletedTasks)))
		}
		if r.Stats.ResolvedBugs > 0 {
			parts = append(parts, pickLocale(isEn, fmt.Sprintf("%d bugs resolved", r.Stats.ResolvedBugs), fmt.Sprintf("解决 Bug %d 个", r.Stats.ResolvedBugs)))
		}
		if r.Stats.ActiveTasks > 0 {
			parts = append(parts, pickLocale(isEn, fmt.Sprintf("%d tasks updated", r.Stats.ActiveTasks), fmt.Sprintf("推进任务 %d 项", r.Stats.ActiveTasks)))
		}
		if r.Stats.Stories > 0 {
			parts = append(parts, pickLocale(isEn, fmt.Sprintf("%d stories", r.Stats.Stories), fmt.Sprintf("需求协作 %d 项", r.Stats.Stories)))
		}
		if r.Stats.Others > 0 {
			parts = append(parts, pickLocale(isEn, fmt.Sprintf("%d others", r.Stats.Others), fmt.Sprintf("其他协作 %d 项", r.Stats.Others)))
		}
		if includeHours && r.Stats.TotalConsumedHours > 0 {
			parts = append(parts, pickLocale(isEn, fmt.Sprintf("total %s", formatCompactHours(r.Stats.TotalConsumedHours)), fmt.Sprintf("累计消耗 %s", formatCompactHours(r.Stats.TotalConsumedHours))))
		}
		if len(parts) > 0 {
			lines = append(lines, "")
			if isEn {
				lines = append(lines, "Summary: "+strings.Join(parts, " | "))
			} else {
				lines = append(lines, "概览："+strings.Join(parts, " ｜ "))
			}
		}
	}

	totalItems := r.Stats.CompletedTasks + r.Stats.ResolvedBugs + r.Stats.ActiveTasks + r.Stats.Stories + r.Stats.Others
	if totalItems == 0 && len(r.InProgressPlan) == 0 {
		lines = append(lines, "", pickLocale(isEn, "No R&D activity recorded for this period.", "当前周期暂无研发操作动态。"))
		return strings.TrimSpace(strings.Join(lines, "\n"))
	}

	appendItem := func(item zentao.WorkReportEntry, idx int, showAction bool) {
		prefix := fmt.Sprintf("%d.", idx+1)
		if isMd {
			prefix = "-"
		}
		hasLink := includeLinks && item.URL != ""
		idPart := ""
		if includeID && item.ObjectID > 0 {
			if isMd && hasLink {
				idPart = fmt.Sprintf("[#%d](%s) ", item.ObjectID, item.URL)
			} else {
				idPart = fmt.Sprintf("[#%d] ", item.ObjectID)
			}
		}
		actPart := ""
		if showAction && item.ActionLabel != "" {
			if item.ObjectLabel != "" {
				actPart = item.ActionLabel + item.ObjectLabel + " "
			} else {
				actPart = item.ActionLabel + " "
			}
		}
		hoursPart := ""
		if includeHours && item.Consumed > 0 {
			if isEn {
				hoursPart = " (" + formatCompactHours(item.Consumed) + ")"
			} else {
				hoursPart = "（消耗 " + formatCompactHours(item.Consumed) + "）"
			}
		}
		linkTail := ""
		if hasLink {
			if isMd {
				if !(includeID && item.ObjectID > 0) {
					linkTail = fmt.Sprintf(" ([%s](%s))", pickLocale(isEn, "link", "链接"), item.URL)
				}
			} else {
				linkTail = " " + item.URL
			}
		}
		lines = append(lines, strings.TrimRight(fmt.Sprintf("%s %s%s%s%s%s", prefix, actPart, idPart, item.Title, hoursPart, linkTail), " "))
		if includeComments && item.Comment != "" {
			compact := strings.Join(strings.Fields(item.Comment), " ")
			if len([]rune(compact)) > 120 {
				compact = string([]rune(compact)[:120])
			}
			if isMd {
				lines = append(lines, "  > "+compact)
			} else {
				lines = append(lines, "   备注："+compact)
			}
		}
	}

	if mode == "daily" {
		for _, group := range r.DailyGroups {
			lines = append(lines, "")
			if isMd {
				lines = append(lines, "### "+group.Date)
			} else {
				lines = append(lines, group.Date+"：")
			}
			for idx, item := range group.Items {
				appendItem(item, idx, true)
			}
		}
	} else {
		sections := []struct {
			heading    string
			items      []zentao.WorkReportEntry
			showAction bool
		}{
			{pickLocale(isEn, fmt.Sprintf("Completed Tasks (%d)", len(r.CompletedTasks)), fmt.Sprintf("已完成任务（%d项）", len(r.CompletedTasks))), r.CompletedTasks, false},
			{pickLocale(isEn, fmt.Sprintf("Resolved / Closed Bugs (%d)", len(r.ResolvedBugs)), fmt.Sprintf("已解决 / 关闭 Bug（%d个）", len(r.ResolvedBugs))), r.ResolvedBugs, false},
			{pickLocale(isEn, fmt.Sprintf("In Progress / Updated Tasks (%d)", len(r.ActiveTasks)), fmt.Sprintf("推进中 / 新建任务（%d项）", len(r.ActiveTasks))), r.ActiveTasks, true},
			{pickLocale(isEn, fmt.Sprintf("Stories & Reviews (%d)", len(r.Stories)), fmt.Sprintf("需求协作与评审（%d项）", len(r.Stories))), r.Stories, true},
			{pickLocale(isEn, fmt.Sprintf("Other R&D Activity (%d)", len(r.Others)), fmt.Sprintf("其他研发协作（%d项）", len(r.Others))), r.Others, true},
		}
		for _, sec := range sections {
			if len(sec.items) == 0 {
				continue
			}
			lines = append(lines, "")
			if isMd {
				lines = append(lines, "### "+sec.heading)
			} else {
				lines = append(lines, sec.heading+"：")
			}
			for idx, item := range sec.items {
				appendItem(item, idx, sec.showAction)
			}
		}
	}

	if includeInProgress && len(r.InProgressPlan) > 0 {
		heading := pickLocale(isEn, fmt.Sprintf("Next / In Progress (%d)", len(r.InProgressPlan)), fmt.Sprintf("进行中 / 后续计划（%d项）", len(r.InProgressPlan)))
		lines = append(lines, "")
		if isMd {
			lines = append(lines, "### "+heading)
		} else {
			lines = append(lines, heading+"：")
		}
		for idx, item := range r.InProgressPlan {
			appendItem(item, idx, false)
		}
	}

	return strings.TrimSpace(strings.Join(lines, "\n"))
}
