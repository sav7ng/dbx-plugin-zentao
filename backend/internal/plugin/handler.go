package plugin

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	dbxpluginsdk "github.com/sav7ng/dbx-plugin-zentao/backend/internal/dbxsdk"
	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/mcp"
	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/service"
	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/zentao"
)

const (
	PluginID       = "io.github.sav7ng.zentao"
	apiCallTimeout = 90 * time.Second
)

type Handler struct {
	mu       sync.RWMutex
	sessions map[string]*service.Service
	mcpPool  *mcp.Pool
}

func NewHandler() *Handler {
	return &Handler{
		sessions: map[string]*service.Service{},
		mcpPool:  mcp.NewPool(),
	}
}

func (h *Handler) Handle(
	_ dbxpluginsdk.RequestContext,
	method string,
	raw json.RawMessage,
	emitter *dbxpluginsdk.Emitter,
) (any, *dbxpluginsdk.PluginError) {
	params := map[string]any{}
	if len(raw) > 0 && string(raw) != "null" {
		if err := json.Unmarshal(raw, &params); err != nil {
			return nil, dbxpluginsdk.NewError(zentao.ErrInvalidParams, "无法解析请求参数")
		}
	}
	notify := func(name string, payload any) {
		if emitter != nil {
			_ = emitter.Event(name, payload)
		}
	}
	result, apiErr := h.Dispatch(method, params, notify)
	if apiErr != nil {
		return nil, dbxpluginsdk.NewError(apiErr.Code, apiErr.Error())
	}
	return result, nil
}

func (h *Handler) Dispatch(method string, params map[string]any, notify func(string, any)) (any, *zentao.APIError) {
	switch method {
	case "connection/test":
		return h.testConnection(params)
	case "connection/connect":
		return h.connect(params, notify)
	case "connection/disconnect":
		return h.disconnect(params, notify)
	case "connection/action":
		return h.action(params)
	case "mcp/tools":
		return mcp.ListResponse(), nil
	case "mcp/call":
		return h.callMCPTool(params)
	}

	svc, err := h.session(strVal(params["connectionId"], ""))
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), apiCallTimeout)
	defer cancel()

	switch method {
	case "zentao/status":
		return svc.Status(), nil
	case "zentao/relogin":
		return svc.Relogin(ctx)
	case "zentao/users":
		return svc.ListUsers(ctx, intVal(params["page"]), intVal(params["limit"]))
	case "zentao/builds":
		items, e := svc.ListBuilds(ctx, intVal(params["projectId"]), intVal(params["executionId"]))
		if e != nil {
			return nil, e
		}
		return map[string]any{"items": items}, nil
	case "zentao/files/image":
		return svc.FetchImage(ctx, strVal(params["src"], ""))

	// My Dashboard & Todos
	case "zentao/my/dashboard":
		return svc.MyDashboard(ctx)
	case "zentao/my/dynamics":
		var f service.DynamicFilter
		if e := decodeMap(params, &f); e != nil {
			return nil, e
		}
		return svc.MyDynamics(ctx, f)
	case "zentao/my/work":
		return svc.MyAssignedItemsFiltered(
			ctx,
			strVal(params["kind"], "task"),
			strVal(params["status"], ""),
			strVal(params["keyword"], ""),
			intVal(params["limit"]),
		)
	case "zentao/my/workReport":
		var f service.WorkReportFilter
		if e := decodeMap(params, &f); e != nil {
			return nil, e
		}
		return svc.GenerateWorkReport(ctx, f)
	case "zentao/messages/unreadCount":
		return svc.UnreadMessageCount(ctx)
	case "zentao/messages/list":
		var f service.MessageFilter
		if e := decodeMap(params, &f); e != nil {
			return nil, e
		}
		return svc.ListMessages(ctx, f)
	case "zentao/messages/markRead":
		var in service.MessageReadInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.MarkMessagesRead(ctx, in)
	case "zentao/messages/delete":
		var in service.MessageDeleteInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.DeleteMessages(ctx, in)
	case "zentao/todos/list":
		res, waitCount, doingCount, e := svc.ListTodos(ctx, service.TodoFilter{
			Type:   strVal(params["type"], "all"),
			Status: strVal(params["status"], "all"),
			Page:   intVal(params["page"]),
			Limit:  intVal(params["limit"]),
		})
		if e != nil {
			return nil, e
		}
		return map[string]any{
			"items":      res.Items,
			"total":      res.Total,
			"page":       res.Page,
			"limit":      res.Limit,
			"waitCount":  waitCount,
			"doingCount": doingCount,
		}, nil
	case "zentao/todos/create":
		var in service.TodoInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.CreateTodo(ctx, in)
	case "zentao/todos/update":
		var in service.TodoInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.UpdateTodo(ctx, intVal(params["id"]), in)
	case "zentao/todos/transition":
		var in service.TodoTransitionInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.TransitionTodo(ctx, in)
	case "zentao/todos/delete":
		return svc.DeleteTodo(ctx, intVal(params["id"]))

	// Products & Stories
	case "zentao/products/list":
		items, e := svc.ListProducts(ctx)
		if e != nil {
			return nil, e
		}
		return map[string]any{"items": items}, nil
	case "zentao/products/plans":
		items, e := svc.ListProductPlans(ctx, intVal(params["productId"]))
		if e != nil {
			return nil, e
		}
		return map[string]any{"items": items}, nil
	case "zentao/stories/list":
		var f service.StoryFilter
		if e := decodeMap(params, &f); e != nil {
			return nil, e
		}
		return svc.ListStories(ctx, f)
	case "zentao/stories/get":
		return svc.GetStory(ctx, intVal(params["id"]))
	case "zentao/stories/create":
		var in service.StoryCreateInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.CreateStory(ctx, in)
	case "zentao/stories/update":
		var in service.StoryUpdateInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.UpdateStory(ctx, in)
	case "zentao/stories/transition":
		var in service.StoryTransitionInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.TransitionStory(ctx, in)
	case "zentao/stories/delete":
		return svc.DeleteStory(ctx, intVal(params["id"]))

	// Projects & Executions
	case "zentao/projects/list":
		return svc.ListProjects(ctx, intVal(params["page"]), intVal(params["limit"]))
	case "zentao/executions/list":
		items, e := svc.ListExecutions(ctx, intVal(params["projectId"]))
		if e != nil {
			return nil, e
		}
		return map[string]any{"items": items}, nil
	case "zentao/executions/get":
		return svc.GetExecution(ctx, intVal(params["id"]))

	// Tasks & Workhours
	case "zentao/tasks/list":
		var f service.TaskFilter
		if e := decodeMap(params, &f); e != nil {
			return nil, e
		}
		return svc.ListTasks(ctx, f)
	case "zentao/tasks/get":
		return svc.GetTask(ctx, intVal(params["id"]))
	case "zentao/tasks/create":
		var in service.TaskCreateInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.CreateTask(ctx, in)
	case "zentao/tasks/update":
		var in service.TaskUpdateInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.UpdateTask(ctx, in)
	case "zentao/tasks/transition":
		var in service.TaskTransitionInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.TransitionTask(ctx, in)
	case "zentao/tasks/recordWorkhour":
		var in service.TaskWorkhourInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.RecordTaskWorkhour(ctx, in)
	case "zentao/tasks/delete":
		return svc.DeleteTask(ctx, intVal(params["id"]))

	// Bugs
	case "zentao/bugs/list":
		var f service.BugFilter
		if e := decodeMap(params, &f); e != nil {
			return nil, e
		}
		return svc.ListBugs(ctx, f)
	case "zentao/bugs/get":
		return svc.GetBug(ctx, intVal(params["id"]))
	case "zentao/bugs/create":
		var in service.BugCreateInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.CreateBug(ctx, in)
	case "zentao/bugs/update":
		var in service.BugUpdateInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.UpdateBug(ctx, in)
	case "zentao/bugs/transition":
		var in service.BugTransitionInput
		if e := decodeMap(params, &in); e != nil {
			return nil, e
		}
		return svc.TransitionBug(ctx, in)
	case "zentao/bugs/delete":
		return svc.DeleteBug(ctx, intVal(params["id"]))

	default:
		return nil, zentao.NewError(zentao.ErrMethodNotFound, "插件不支持该方法："+method)
	}
}

// --- Connection Lifecycle ---

type lifecycleParams struct {
	Provider struct {
		ID           string `json:"id"`
		DatabaseType string `json:"databaseType"`
	} `json:"provider"`
	Connection struct {
		ID                string         `json:"id"`
		Name              string         `json:"name"`
		Host              string         `json:"host"`
		Port              int            `json:"port"`
		Username          string         `json:"username"`
		Password          string         `json:"password"`
		ExternalConfig    map[string]any `json:"external_config"`
		ConnectionSecrets map[string]any `json:"connection_secrets"`
	} `json:"connection"`
	Runtime struct {
		Host string `json:"host"`
		Port int    `json:"port"`
	} `json:"runtime"`
	Action struct {
		ID string `json:"id"`
	} `json:"action"`
}

func resolveEndpoint(lc lifecycleParams) (zentao.EndpointConfig, *zentao.APIError) {
	host := strings.TrimSpace(lc.Runtime.Host)
	if host == "" {
		host = strings.TrimSpace(lc.Connection.Host)
	}
	port := lc.Runtime.Port
	if port <= 0 {
		port = lc.Connection.Port
	}
	cfg := lc.Connection.ExternalConfig
	scheme := strings.ToLower(strings.TrimSpace(strVal(cfg["scheme"], "https")))
	contextPath := strVal(cfg["context_path"], "/")

	baseURL, err := zentao.BuildBaseURL(scheme, host, port, contextPath)
	if err != nil {
		return zentao.EndpointConfig{}, err
	}

	username := strings.TrimSpace(lc.Connection.Username)
	password := lc.Connection.Password
	secrets := lc.Connection.ConnectionSecrets
	if password == "" && secrets != nil {
		password = strVal(secrets["password"], "")
	}
	apiToken := ""
	sessionCookie := ""
	if secrets != nil {
		apiToken = strings.TrimSpace(strVal(secrets["api_token"], ""))
		sessionCookie = strings.TrimSpace(strVal(secrets["session_cookie"], ""))
	}

	return zentao.EndpointConfig{
		BaseURL:       baseURL,
		Username:      username,
		Password:      password,
		APIToken:      apiToken,
		SessionCookie: sessionCookie,
		Timeout:       zentao.ClampTimeout(intVal(cfg["connect_timeout_secs"])),
		InsecureTLS:   boolVal(cfg["skip_tls_verify"]),
	}, nil
}

func (h *Handler) testConnection(params map[string]any) (any, *zentao.APIError) {
	var lc lifecycleParams
	if err := decodeMap(params, &lc); err != nil {
		return map[string]any{"success": false, "message": err.Error()}, nil
	}
	cfg, err := resolveEndpoint(lc)
	if err != nil {
		return map[string]any{"success": false, "message": err.Error()}, nil
	}
	client, clientErr := zentao.NewClient(cfg)
	if clientErr != nil {
		return map[string]any{"success": false, "message": "初始化 HTTP 客户端失败"}, nil
	}
	svc := service.New(client)
	ctx, cancel := context.WithTimeout(context.Background(), cfg.Timeout)
	defer cancel()
	status, connErr := svc.Connect(ctx)
	if connErr != nil {
		return map[string]any{"success": false, "message": zentao.Redact(connErr.Error(), cfg.Secrets()...)}, nil
	}
	channels := "REST v1"
	if status.RestAPIAvailable && status.PageAPIAvailable {
		channels = "REST v1 + 内置 JSON 双通道"
	} else if status.PageAPIAvailable {
		channels = "内置 JSON 会话通道"
	}
	userLabel := cfg.Username
	if status.Profile != nil && status.Profile.Realname != "" {
		userLabel = status.Profile.Realname
	}
	return map[string]any{
		"success": true,
		"message": fmt.Sprintf("连接成功：%s（用户 %s，%s）", cfg.BaseURL, userLabel, channels),
	}, nil
}

func (h *Handler) connect(params map[string]any, notify func(string, any)) (any, *zentao.APIError) {
	var lc lifecycleParams
	if err := decodeMap(params, &lc); err != nil {
		return nil, err
	}
	connID := strings.TrimSpace(lc.Connection.ID)
	if connID == "" {
		return nil, zentao.NewError(zentao.ErrInvalidParams, "缺少连接 ID")
	}
	cfg, err := resolveEndpoint(lc)
	if err != nil {
		return nil, err
	}
	client, clientErr := zentao.NewClient(cfg)
	if clientErr != nil {
		return nil, zentao.NewError(zentao.ErrUpstream, "初始化 HTTP 客户端失败")
	}
	svc := service.New(client)
	ctx, cancel := context.WithTimeout(context.Background(), cfg.Timeout)
	defer cancel()
	status, connErr := svc.Connect(ctx)
	if connErr != nil {
		return nil, zentao.NewError(connErr.Code, zentao.Redact(connErr.Error(), cfg.Secrets()...))
	}

	h.mu.Lock()
	h.sessions[connID] = svc
	h.mu.Unlock()

	notify("zentao/connectionChanged", map[string]any{
		"connectionId": connID,
		"state":        "connected",
		"status":       status,
	})
	return map[string]any{
		"success": true,
		"message": fmt.Sprintf("已连接 %s", cfg.BaseURL),
		"status":  status,
	}, nil
}

func (h *Handler) disconnect(params map[string]any, notify func(string, any)) (any, *zentao.APIError) {
	connID := strVal(params["connectionId"], "")
	if connID == "" {
		if connMap, ok := params["connection"].(map[string]any); ok {
			connID = strVal(connMap["id"], "")
		}
	}
	h.mu.Lock()
	delete(h.sessions, connID)
	h.mu.Unlock()
	notify("zentao/connectionChanged", map[string]any{
		"connectionId": connID,
		"state":        "disconnected",
	})
	return map[string]any{"success": true}, nil
}

func (h *Handler) action(params map[string]any) (any, *zentao.APIError) {
	var lc lifecycleParams
	if err := decodeMap(params, &lc); err != nil {
		return nil, err
	}
	switch lc.Action.ID {
	case "detect-endpoint":
		return detectEndpoint(lc)
	default:
		return nil, zentao.NewError(zentao.ErrInvalidParams, "未知连接动作："+lc.Action.ID)
	}
}

func (h *Handler) callMCPTool(params map[string]any) (any, *zentao.APIError) {
	lcMap, ok := params["lifecycle"].(map[string]any)
	if !ok {
		return mcp.TextResult("Missing connection lifecycle payload", true), nil
	}
	var lc lifecycleParams
	if err := decodeMap(lcMap, &lc); err != nil {
		return mcp.TextResult("Invalid lifecycle payload: "+err.Error(), true), nil
	}
	cfg, err := resolveEndpoint(lc)
	if err != nil {
		return mcp.TextResult(err.Error(), true), nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), apiCallTimeout)
	defer cancel()
	svc, connErr := h.mcpPool.GetOrCreate(ctx, lc.Connection.ID, cfg)
	if connErr != nil {
		return mcp.TextResult(zentao.Redact(connErr.Error(), cfg.Secrets()...), true), nil
	}
	args, _ := params["arguments"].(map[string]any)
	return mcp.Call(ctx, svc, strVal(params["tool"], ""), args), nil
}

func (h *Handler) session(connID string) (*service.Service, *zentao.APIError) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	if connID != "" {
		if svc, ok := h.sessions[connID]; ok {
			return svc, nil
		}
	}
	return nil, zentao.NewError(zentao.ErrNoSession, "禅道连接会话已失效，请在侧边栏重新打开该连接")
}

func decodeMap(m map[string]any, target any) *zentao.APIError {
	encoded, err := json.Marshal(m)
	if err != nil {
		return zentao.NewError(zentao.ErrInvalidParams, "无法解析参数")
	}
	if err := json.Unmarshal(encoded, target); err != nil {
		return zentao.NewErrorWithDetail(zentao.ErrInvalidParams, "参数格式错误", err.Error())
	}
	return nil
}

func strVal(v any, fallback string) string {
	switch x := v.(type) {
	case string:
		if strings.TrimSpace(x) != "" {
			return strings.TrimSpace(x)
		}
	case float64:
		return strconv.Itoa(int(x))
	}
	return fallback
}

func intVal(v any) int {
	switch x := v.(type) {
	case int:
		return x
	case float64:
		return int(x)
	case string:
		n, _ := strconv.Atoi(strings.TrimSpace(x))
		return n
	default:
		return 0
	}
}

func boolVal(v any) bool {
	switch x := v.(type) {
	case bool:
		return x
	case string:
		return strings.EqualFold(x, "true") || x == "1"
	case float64:
		return x != 0
	default:
		return false
	}
}
