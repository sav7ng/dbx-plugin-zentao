package mcp

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/service"
	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/zentao"
)

const sessionCacheTTL = 10 * time.Minute

type cachedSession struct {
	svc         *service.Service
	fingerprint string
	lastUsed    time.Time
}

// Pool caches ZenTao dual-API sessions for stateless mcp/call requests keyed by
// connection ID and verified by config fingerprint.
type Pool struct {
	mu       sync.Mutex
	sessions map[string]*cachedSession
}

func NewPool() *Pool {
	return &Pool{sessions: map[string]*cachedSession{}}
}

func (p *Pool) GetOrCreate(ctx context.Context, connID string, cfg zentao.EndpointConfig) (*service.Service, *zentao.APIError) {
	fp := cfg.Fingerprint()
	key := strings.TrimSpace(connID)
	if key == "" {
		key = fp
	}
	now := time.Now()

	p.mu.Lock()
	for k, entry := range p.sessions {
		if now.Sub(entry.lastUsed) > sessionCacheTTL {
			delete(p.sessions, k)
		}
	}
	if entry, ok := p.sessions[key]; ok && entry.fingerprint == fp {
		entry.lastUsed = now
		svc := entry.svc
		p.mu.Unlock()
		return svc, nil
	}
	p.mu.Unlock()

	client, err := zentao.NewClient(cfg)
	if err != nil {
		return nil, zentao.NewErrorWithDetail(zentao.ErrUpstream, "初始化禅道客户端失败", zentao.Redact(err.Error(), cfg.Secrets()...))
	}
	svc := service.New(client)
	if _, connErr := svc.Connect(ctx); connErr != nil {
		return nil, connErr
	}

	p.mu.Lock()
	p.sessions[key] = &cachedSession{svc: svc, fingerprint: fp, lastUsed: now}
	p.mu.Unlock()
	return svc, nil
}

// Call executes one MCP tool against the resolved service and returns a standard
// MCP CallToolResult payload.
func Call(ctx context.Context, svc *service.Service, tool string, args map[string]any) map[string]any {
	res, err := dispatchTool(ctx, svc, strings.TrimSpace(tool), args)
	if err != nil {
		safeMsg := zentao.Redact(err.Error(), svc.Client().Config().Secrets()...)
		return TextResult(safeMsg, true)
	}
	encoded, marshalErr := json.MarshalIndent(res, "", "  ")
	if marshalErr != nil {
		return TextResult("序列化工具结果失败", true)
	}
	return TextResult(string(encoded), false)
}

func TextResult(text string, isError bool) map[string]any {
	return map[string]any{
		"content": []any{map[string]any{"type": "text", "text": text}},
		"isError": isError,
	}
}

func dispatchTool(ctx context.Context, svc *service.Service, tool string, args map[string]any) (any, *zentao.APIError) {
	switch tool {
	// my
	case "my_profile":
		return svc.Profile(ctx)
	case "my_dashboard":
		return svc.MyDashboard(ctx)
	case "my_assigned_items":
		return svc.MyAssignedItemsFiltered(
			ctx,
			argStr(args, "kind"),
			argStr(args, "status"),
			argStr(args, "keyword"),
			argInt(args, "limit"),
		)
	case "my_dynamics":
		return svc.MyDynamics(ctx, service.DynamicFilter{
			Type:      argStr(args, "type"),
			HideLogin: argBool(args, "hideLogin"),
			Keyword:   argStr(args, "keyword"),
		})
	case "generate_work_report":
		return svc.GenerateWorkReport(ctx, service.WorkReportFilter{
			Period:            argStr(args, "period"),
			Mode:              argStr(args, "mode"),
			Format:            argStr(args, "format"),
			Locale:            argStr(args, "locale"),
			IncludeID:         argBoolPtr(args, "includeId"),
			IncludeHours:      argBoolPtr(args, "includeHours"),
			IncludeStats:      argBoolPtr(args, "includeStats"),
			IncludeInProgress: argBoolPtr(args, "includeInProgress"),
			IncludeComments:   argBoolPtr(args, "includeComments"),
			IncludeLinks:      argBoolPtr(args, "includeLinks"),
		})
	case "list_todos":
		items, waitCount, doingCount, err := svc.ListTodos(ctx, service.TodoFilter{
			Type:   argStr(args, "type"),
			Status: argStr(args, "status"),
			Page:   argInt(args, "page"),
			Limit:  argInt(args, "limit"),
		})
		if err != nil {
			return nil, err
		}
		return map[string]any{
			"items":      items.Items,
			"total":      items.Total,
			"page":       items.Page,
			"limit":      items.Limit,
			"waitCount":  waitCount,
			"doingCount": doingCount,
		}, nil
	case "create_todo":
		return svc.CreateTodo(ctx, service.TodoInput{
			Name:       argStr(args, "name"),
			Date:       argStr(args, "date"),
			Type:       argStr(args, "type"),
			Pri:        argInt(args, "pri"),
			Status:     argStr(args, "status"),
			AssignedTo: argStr(args, "assignedTo"),
			ObjectID:   argInt(args, "objectId"),
			Begin:      argStr(args, "begin"),
			End:        argStr(args, "end"),
			Desc:       argStr(args, "desc"),
			Private:    argBool(args, "private"),
		})
	case "update_todo":
		return svc.UpdateTodo(ctx, argInt(args, "id"), service.TodoInput{
			Name:       argStr(args, "name"),
			Date:       argStr(args, "date"),
			Type:       argStr(args, "type"),
			Pri:        argInt(args, "pri"),
			Status:     argStr(args, "status"),
			AssignedTo: argStr(args, "assignedTo"),
			ObjectID:   argInt(args, "objectId"),
			Begin:      argStr(args, "begin"),
			End:        argStr(args, "end"),
			Desc:       argStr(args, "desc"),
			Private:    argBool(args, "private"),
		})
	case "transition_todo":
		return svc.TransitionTodo(ctx, service.TodoTransitionInput{
			ID:         argInt(args, "id"),
			Action:     argStr(args, "action"),
			AssignedTo: argStr(args, "assignedTo"),
			Date:       argStr(args, "date"),
		})
	case "delete_todo":
		return svc.DeleteTodo(ctx, argInt(args, "id"))
	case "get_unread_message_count":
		return svc.UnreadMessageCount(ctx)
	case "list_messages":
		return svc.ListMessages(ctx, service.MessageFilter{
			Tab:        argStr(args, "tab"),
			ObjectType: argStr(args, "objectType"),
			Keyword:    argStr(args, "keyword"),
			Limit:      argInt(args, "limit"),
		})
	case "mark_messages_read":
		return svc.MarkMessagesRead(ctx, service.MessageReadInput{
			ID:     argInt(args, "messageId"),
			All:    argBool(args, "all"),
			Unread: strings.EqualFold(argStr(args, "action"), "unread"),
		})
	case "delete_messages":
		return svc.DeleteMessages(ctx, service.MessageDeleteInput{
			ID:    argInt(args, "messageId"),
			Scope: argStr(args, "scope"),
		})

	// products
	case "list_products":
		items, err := svc.ListProducts(ctx)
		if err != nil {
			return nil, err
		}
		return map[string]any{"items": items, "total": len(items)}, nil
	case "list_product_plans":
		items, err := svc.ListProductPlans(ctx, argInt(args, "productId"))
		if err != nil {
			return nil, err
		}
		return map[string]any{"items": items, "total": len(items)}, nil
	case "list_stories":
		return svc.ListStories(ctx, service.StoryFilter{
			ProductID:   argInt(args, "productId"),
			ProjectID:   argInt(args, "projectId"),
			ExecutionID: argInt(args, "executionId"),
			Status:      argStr(args, "status"),
			Stage:       argStr(args, "stage"),
			AssignedTo:  argStr(args, "assignedTo"),
			Keyword:     argStr(args, "keyword"),
			Page:        argInt(args, "page"),
			Limit:       argInt(args, "limit"),
		})
	case "get_story":
		return svc.GetStory(ctx, argInt(args, "id"))
	case "create_story":
		return svc.CreateStory(ctx, service.StoryCreateInput{
			Product:    argInt(args, "product"),
			Title:      argStr(args, "title"),
			Spec:       argStr(args, "spec"),
			Verify:     argStr(args, "verify"),
			Pri:        argInt(args, "pri"),
			Category:   argStr(args, "category"),
			Source:     argStr(args, "source"),
			SourceNote: argStr(args, "sourceNote"),
			Estimate:   argFloat(args, "estimate"),
			Keywords:   argStr(args, "keywords"),
		})
	case "update_story":
		return svc.UpdateStory(ctx, service.StoryUpdateInput{
			ID:         argInt(args, "id"),
			Title:      argStr(args, "title"),
			Spec:       argStr(args, "spec"),
			Verify:     argStr(args, "verify"),
			Module:     argInt(args, "module"),
			Source:     argStr(args, "source"),
			SourceNote: argStr(args, "sourceNote"),
			Pri:        argInt(args, "pri"),
			Category:   argStr(args, "category"),
			Estimate:   argFloat(args, "estimate"),
			Keywords:   argStr(args, "keywords"),
		})
	case "transition_story":
		return svc.TransitionStory(ctx, service.StoryTransitionInput{
			ID:           argInt(args, "id"),
			Action:       argStr(args, "action"),
			Result:       argStr(args, "result"),
			AssignedTo:   argStr(args, "assignedTo"),
			ClosedReason: argStr(args, "closedReason"),
			Comment:      argStr(args, "comment"),
		})
	case "delete_story":
		return svc.DeleteStory(ctx, argInt(args, "id"))

	// projects
	case "list_projects":
		return svc.ListProjects(ctx, argInt(args, "page"), argInt(args, "limit"))
	case "list_executions":
		items, err := svc.ListExecutions(ctx, argInt(args, "projectId"))
		if err != nil {
			return nil, err
		}
		return map[string]any{"items": items, "total": len(items)}, nil
	case "get_execution":
		return svc.GetExecution(ctx, argInt(args, "id"))

	// tasks
	case "list_tasks":
		return svc.ListTasks(ctx, service.TaskFilter{
			ExecutionID: argInt(args, "executionId"),
			Status:      argStr(args, "status"),
			Type:        argStr(args, "type"),
			AssignedTo:  argStr(args, "assignedTo"),
			Keyword:     argStr(args, "keyword"),
			Page:        argInt(args, "page"),
			Limit:       argInt(args, "limit"),
		})
	case "get_task":
		return svc.GetTask(ctx, argInt(args, "id"))
	case "create_task":
		return svc.CreateTask(ctx, service.TaskCreateInput{
			Execution:  argInt(args, "execution"),
			Name:       argStr(args, "name"),
			Type:       argStr(args, "type"),
			AssignedTo: argStr(args, "assignedTo"),
			EstStarted: argStr(args, "estStarted"),
			Deadline:   argStr(args, "deadline"),
			Pri:        argInt(args, "pri"),
			Estimate:   argFloat(args, "estimate"),
			Story:      argInt(args, "story"),
			Module:     argInt(args, "module"),
			FromBug:    argInt(args, "fromBug"),
			Desc:       argStr(args, "desc"),
		})
	case "update_task":
		return svc.UpdateTask(ctx, service.TaskUpdateInput{
			ID:         argInt(args, "id"),
			Name:       argStr(args, "name"),
			Type:       argStr(args, "type"),
			Status:     argStr(args, "status"),
			AssignedTo: argStrPtr(args, "assignedTo"),
			Pri:        argInt(args, "pri"),
			Estimate:   argFloatPtr(args, "estimate"),
			Left:       argFloatPtr(args, "left"),
			EstStarted: argStrPtr(args, "estStarted"),
			Deadline:   argStrPtr(args, "deadline"),
			Desc:       argStrPtr(args, "desc"),
			Keywords:   argStrPtr(args, "keywords"),
			Mailto:     argStrSlicePtr(args, "mailto"),
			Comment:    argStr(args, "comment"),
			Story:      argInt(args, "story"),
			Module:     argInt(args, "module"),
			FromBug:    argInt(args, "fromBug"),
		})
	case "transition_task":
		return svc.TransitionTask(ctx, service.TaskTransitionInput{
			ID:           argInt(args, "id"),
			ExecutionID:  argInt(args, "executionId"),
			Action:       argStr(args, "action"),
			AssignedTo:   argStr(args, "assignedTo"),
			Consumed:     argFloat(args, "consumed"),
			Left:         argFloat(args, "left"),
			RealStarted:  argStr(args, "realStarted"),
			FinishedDate: argStr(args, "finishedDate"),
			Comment:      argStr(args, "comment"),
		})
	case "record_task_workhour":
		return svc.RecordTaskWorkhour(ctx, service.TaskWorkhourInput{
			TaskID:   argInt(args, "taskId"),
			Date:     argStr(args, "date"),
			Consumed: argFloat(args, "consumed"),
			Left:     argFloat(args, "left"),
			Work:     argStr(args, "work"),
		})
	case "delete_task":
		return svc.DeleteTask(ctx, argInt(args, "id"))

	// bugs
	case "list_bugs":
		return svc.ListBugs(ctx, service.BugFilter{
			ProductID:  argInt(args, "productId"),
			Status:     argStr(args, "status"),
			Severity:   argInt(args, "severity"),
			Pri:        argInt(args, "pri"),
			AssignedTo: argStr(args, "assignedTo"),
			Keyword:    argStr(args, "keyword"),
			Page:       argInt(args, "page"),
			Limit:      argInt(args, "limit"),
		})
	case "get_bug":
		return svc.GetBug(ctx, argInt(args, "id"))
	case "create_bug":
		return svc.CreateBug(ctx, service.BugCreateInput{
			Product:     argInt(args, "product"),
			Title:       argStr(args, "title"),
			Severity:    argInt(args, "severity"),
			Pri:         argInt(args, "pri"),
			Type:        argStr(args, "type"),
			Steps:       argStr(args, "steps"),
			Execution:   argInt(args, "execution"),
			Story:       argInt(args, "story"),
			Task:        argInt(args, "task"),
			Module:      argInt(args, "module"),
			AssignedTo:  argStr(args, "assignedTo"),
			Deadline:    argStr(args, "deadline"),
			OpenedBuild: argStrSlice(args, "openedBuild"),
			OS:          argStr(args, "os"),
			Browser:     argStr(args, "browser"),
			Keywords:    argStr(args, "keywords"),
		})
	case "update_bug":
		return svc.UpdateBug(ctx, service.BugUpdateInput{
			ID:          argInt(args, "id"),
			Title:       argStr(args, "title"),
			Severity:    argInt(args, "severity"),
			Pri:         argInt(args, "pri"),
			Type:        argStr(args, "type"),
			Steps:       argStr(args, "steps"),
			Execution:   argInt(args, "execution"),
			Story:       argInt(args, "story"),
			Task:        argInt(args, "task"),
			Module:      argInt(args, "module"),
			Deadline:    argStr(args, "deadline"),
			OpenedBuild: argStrSlice(args, "openedBuild"),
			Keywords:    argStr(args, "keywords"),
		})
	case "transition_bug":
		return svc.TransitionBug(ctx, service.BugTransitionInput{
			ID:            argInt(args, "id"),
			Action:        argStr(args, "action"),
			AssignedTo:    argStr(args, "assignedTo"),
			Resolution:    argStr(args, "resolution"),
			ResolvedBuild: argStr(args, "resolvedBuild"),
			ResolvedDate:  argStr(args, "resolvedDate"),
			Pri:           argInt(args, "pri"),
			Comment:       argStr(args, "comment"),
		})
	case "delete_bug":
		return svc.DeleteBug(ctx, argInt(args, "id"))

	// users
	case "list_users":
		return svc.ListUsers(ctx, argInt(args, "page"), argInt(args, "limit"))
	case "list_builds":
		items, err := svc.ListBuilds(ctx, argInt(args, "projectId"), argInt(args, "executionId"))
		if err != nil {
			return nil, err
		}
		return map[string]any{"items": items, "total": len(items)}, nil

	default:
		return nil, zentao.NewError(zentao.ErrMethodNotFound, fmt.Sprintf("Unknown MCP tool: %s", tool))
	}
}

func argStr(m map[string]any, k string) string {
	if m == nil {
		return ""
	}
	switch v := m[k].(type) {
	case string:
		return strings.TrimSpace(v)
	case json.Number:
		return v.String()
	case float64:
		return fmt.Sprintf("%v", v)
	default:
		return ""
	}
}

func argInt(m map[string]any, k string) int {
	if m == nil {
		return 0
	}
	switch v := m[k].(type) {
	case int:
		return v
	case float64:
		return int(v)
	case json.Number:
		n, _ := v.Int64()
		return int(n)
	case string:
		var n int
		_, _ = fmt.Sscanf(strings.TrimSpace(v), "%d", &n)
		return n
	default:
		return 0
	}
}

func argFloat(m map[string]any, k string) float64 {
	if m == nil {
		return 0
	}
	switch v := m[k].(type) {
	case float64:
		return v
	case int:
		return float64(v)
	case json.Number:
		f, _ := v.Float64()
		return f
	case string:
		var f float64
		_, _ = fmt.Sscanf(strings.TrimSpace(v), "%f", &f)
		return f
	default:
		return 0
	}
}

func argBool(m map[string]any, k string) bool {
	if m == nil {
		return false
	}
	switch v := m[k].(type) {
	case bool:
		return v
	case string:
		return strings.EqualFold(v, "true") || v == "1"
	case float64:
		return v != 0
	default:
		return false
	}
}

func argBoolPtr(m map[string]any, k string) *bool {
	if m == nil {
		return nil
	}
	raw, ok := m[k]
	if !ok || raw == nil {
		return nil
	}
	var b bool
	switch v := raw.(type) {
	case bool:
		b = v
	case string:
		b = strings.EqualFold(v, "true") || v == "1"
	case float64:
		b = v != 0
	default:
		return nil
	}
	return &b
}

func argStrSlice(m map[string]any, k string) []string {
	if m == nil {
		return nil
	}
	raw, ok := m[k]
	if !ok || raw == nil {
		return nil
	}
	switch v := raw.(type) {
	case []string:
		return v
	case []any:
		out := make([]string, 0, len(v))
		for _, item := range v {
			if s, ok := item.(string); ok && strings.TrimSpace(s) != "" {
				out = append(out, strings.TrimSpace(s))
			}
		}
		return out
	case string:
		if strings.TrimSpace(v) == "" {
			return nil
		}
		return []string{strings.TrimSpace(v)}
	default:
		return nil
	}
}

func argStrPtr(m map[string]any, k string) *string {
	if m == nil {
		return nil
	}
	raw, ok := m[k]
	if !ok || raw == nil {
		return nil
	}
	var s string
	switch v := raw.(type) {
	case string:
		s = v
	case json.Number:
		s = v.String()
	case float64:
		s = fmt.Sprintf("%v", v)
	default:
		return nil
	}
	return &s
}

func argFloatPtr(m map[string]any, k string) *float64 {
	if m == nil {
		return nil
	}
	raw, ok := m[k]
	if !ok || raw == nil {
		return nil
	}
	var f float64
	switch v := raw.(type) {
	case float64:
		f = v
	case int:
		f = float64(v)
	case json.Number:
		parsed, err := v.Float64()
		if err != nil {
			return nil
		}
		f = parsed
	case string:
		trimmed := strings.TrimSpace(v)
		if trimmed == "" {
			return nil
		}
		if _, err := fmt.Sscanf(trimmed, "%f", &f); err != nil {
			return nil
		}
	default:
		return nil
	}
	return &f
}

func argStrSlicePtr(m map[string]any, k string) *[]string {
	if m == nil {
		return nil
	}
	raw, ok := m[k]
	if !ok || raw == nil {
		return nil
	}
	var out []string
	switch v := raw.(type) {
	case []string:
		out = make([]string, 0, len(v))
		for _, item := range v {
			if s := strings.TrimSpace(item); s != "" {
				out = append(out, s)
			}
		}
	case []any:
		out = make([]string, 0, len(v))
		for _, item := range v {
			if s, ok := item.(string); ok && strings.TrimSpace(s) != "" {
				out = append(out, strings.TrimSpace(s))
			}
		}
	case string:
		out = make([]string, 0)
		for _, part := range strings.Split(v, ",") {
			if s := strings.TrimSpace(part); s != "" {
				out = append(out, s)
			}
		}
	default:
		return nil
	}
	return &out
}
