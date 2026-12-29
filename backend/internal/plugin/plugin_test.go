package plugin

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"
)

func TestConnectionLifecycleAndRestOnlyDegradation(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php/v1/tokens":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"token":"rest-tok"}`))
		case "/api.php/v1/user":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"profile":{"id":1,"account":"alice","realname":"Alice"}}`))
		case "/api.php/v1/users":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"users":[{"id":1,"account":"alice","realname":"Alice"}]}`))
		case "/index.php":
			// Simulate built-in JSON page API disabled / rejected.
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`forbidden`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	u, _ := url.Parse(srv.URL)
	port, _ := strconv.Atoi(u.Port())

	h := NewHandler()
	params := map[string]any{
		"connection": map[string]any{
			"id":       "conn-1",
			"name":     "Mock ZenTao",
			"host":     u.Hostname(),
			"port":     float64(port),
			"username": "alice",
			"password": "secret-password-xyz",
			"external_config": map[string]any{
				"scheme":       "http",
				"context_path": "/",
			},
		},
	}

	// connect should succeed gracefully even though page API returned 403.
	res, err := h.Dispatch("connection/connect", params, func(string, any) {})
	if err != nil {
		t.Fatalf("expected graceful REST-only connect, got error: %v", err)
	}
	resMap := res.(map[string]any)
	statusRaw, _ := json.Marshal(resMap["status"])
	if !strings.Contains(string(statusRaw), `"restApiAvailable":true`) || !strings.Contains(string(statusRaw), `"pageApiAvailable":false`) {
		t.Fatalf("unexpected channel status: %s", statusRaw)
	}

	// detect-endpoint should detect the mock REST v1 server.
	det, err := h.Dispatch("connection/action", map[string]any{
		"connection": params["connection"],
		"action":     map[string]any{"id": "detect-endpoint"},
	}, func(string, any) {})
	if err != nil {
		t.Fatalf("detect-endpoint error: %v", err)
	}
	detMap := det.(map[string]any)
	if detMap["success"] != true {
		t.Fatalf("expected detect-endpoint success, got %+v", detMap)
	}

	// mcp/call missing lifecycle returns isError safely.
	mcpRes, err := h.Dispatch("mcp/call", map[string]any{"tool": "my_profile"}, func(string, any) {})
	if err != nil {
		t.Fatalf("mcp/call should return CallToolResult, not RPC error: %v", err)
	}
	if mcpRes.(map[string]any)["isError"] != true {
		t.Fatalf("expected isError: true for missing lifecycle")
	}

	// disconnect removes session.
	_, _ = h.Dispatch("connection/disconnect", map[string]any{"connectionId": "conn-1"}, func(string, any) {})
	if _, err := h.Dispatch("zentao/status", map[string]any{"connectionId": "conn-1"}, func(string, any) {}); err == nil {
		t.Fatalf("expected error after disconnect")
	}
}

func TestListUsersFallbackWhenNoCompanyBrowsePriv(t *testing.T) {
	var sawOrderedWork bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php/v1/tokens":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"token":"tok-dev"}`))
			return
		case "/api.php/v1/user":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"profile":{"id":14,"account":"dev1","realname":"Dev One","role":{"code":"dev","name":"研发"}}}`))
			return
		case "/api.php/v1/users":
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"error":"error: no company-browse priv."}`))
			return
		case "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "my" && f == "todo" {
				inner, _ := json.Marshal(map[string]any{"todos": []any{}, "account": "dev1", "users": map[string]string{"dev1": "Dev One"}})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "my" && f == "work" {
				// Confirm exact positional ordering is preserved (mode -> type -> param -> orderBy -> recTotal -> recPerPage -> pageID).
				if strings.HasPrefix(r.URL.RawQuery, "m=my&f=work&mode=task&type=assignedTo&param=0&orderBy=id_desc&recTotal=0&recPerPage=") {
					sawOrderedWork = true
				}
				inner, _ := json.Marshal(map[string]any{
					"tasks":     []map[string]any{{"id": 1, "name": "Task 1", "status": "wait"}},
					"todoCount": map[string]int{"task": 1, "story": 0, "bug": 0},
					"users":     map[string]string{"dev1": "Dev One", "andy": "Andy Chen", "closed": "Closed"},
				})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	u, _ := url.Parse(srv.URL)
	port, _ := strconv.Atoi(u.Port())

	h := NewHandler()
	params := map[string]any{
		"connection": map[string]any{
			"id":              "conn-dev",
			"name":            "Dev ZenTao",
			"host":            u.Hostname(),
			"port":            float64(port),
			"username":        "dev1",
			"password":        "pw",
			"external_config": map[string]any{"scheme": "http", "context_path": "/"},
		},
	}
	if _, err := h.Dispatch("connection/connect", params, func(string, any) {}); err != nil {
		t.Fatalf("connect failed: %v", err)
	}
	res, err := h.Dispatch("zentao/users", map[string]any{"connectionId": "conn-dev"}, func(string, any) {})
	if err != nil {
		t.Fatalf("expected users fallback to succeed, got error: %v", err)
	}
	raw, _ := json.Marshal(res)
	if !strings.Contains(string(raw), "Andy Chen") || !strings.Contains(string(raw), "Dev One") || strings.Contains(string(raw), `"closed"`) {
		t.Fatalf("unexpected fallback users: %s", raw)
	}
	if !sawOrderedWork {
		t.Fatalf("expected exact positional query order on m=my&f=work")
	}
}

func TestMyDynamicsAndEmptyDateGroups(t *testing.T) {
	var sawOrderedToday bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php/v1/tokens":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"token":"tok-dyn"}`))
			return
		case "/api.php/v1/user":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"profile":{"id":14,"account":"dev1","realname":"Dev One","role":{"code":"dev","name":"研发"}}}`))
			return
		case "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "my" && f == "todo" {
				inner, _ := json.Marshal(map[string]any{"todos": []any{}, "account": "dev1", "users": map[string]string{"dev1": "Dev One"}})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "my" && f == "dynamic" {
				if strings.HasPrefix(r.URL.RawQuery, "m=my&f=dynamic&type=today&recTotal=0&date=&direction=next&t=json") {
					sawOrderedToday = true
					inner, _ := json.Marshal(map[string]any{
						"title":    "地盘-我的动态",
						"type":     "today",
						"recTotal": 2,
						"users":    map[string]string{"dev1": "Dev One"},
						"dateGroups": map[string]any{
							"2026年12月28日": []map[string]any{
								{"id": 100, "objectType": "user", "objectID": 14, "actor": "dev1", "action": "login", "actionLabel": "登录系统", "objectLabel": "用户", "objectName": "Dev One", "time": "15:07", "originalDate": "2026-12-28 15:07:08", "major": 0},
								{"id": 99, "objectType": "task", "objectID": 2983, "project": 1, "execution": 33, "actor": "dev1", "action": "finished", "actionLabel": "完成了", "objectLabel": "任务", "objectName": "压测环境", "time": "14:34", "originalDate": "2026-12-28 14:34:59", "major": 1},
							},
						},
					})
					_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
					return
				}
				// Simulate ZenTao returning empty array [] when no dynamics exist (e.g. yesterday).
				inner, _ := json.Marshal(map[string]any{
					"title":      "地盘-我的动态",
					"type":       "yesterday",
					"recTotal":   0,
					"users":      map[string]string{},
					"dateGroups": []any{},
				})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	u, _ := url.Parse(srv.URL)
	port, _ := strconv.Atoi(u.Port())

	h := NewHandler()
	params := map[string]any{
		"connection": map[string]any{
			"id":              "conn-dyn",
			"name":            "Dyn ZenTao",
			"host":            u.Hostname(),
			"port":            float64(port),
			"username":        "dev1",
			"password":        "pw",
			"external_config": map[string]any{"scheme": "http", "context_path": "/"},
		},
	}
	if _, err := h.Dispatch("connection/connect", params, func(string, any) {}); err != nil {
		t.Fatalf("connect failed: %v", err)
	}

	// Filter hideLogin=true should keep only task #2983.
	res, err := h.Dispatch("zentao/my/dynamics", map[string]any{"connectionId": "conn-dyn", "type": "today", "hideLogin": true}, func(string, any) {})
	if err != nil {
		t.Fatalf("my/dynamics today failed: %v", err)
	}
	raw, _ := json.Marshal(res)
	if !strings.Contains(string(raw), `"objectID":2983`) || strings.Contains(string(raw), `"login"`) || !strings.Contains(string(raw), `"major":true`) {
		t.Fatalf("unexpected dynamics today result: %s", raw)
	}
	if !sawOrderedToday {
		t.Fatalf("expected exact positional query order on m=my&f=dynamic")
	}

	// Empty array dateGroups: [] should decode cleanly with 0 groups.
	res2, err := h.Dispatch("zentao/my/dynamics", map[string]any{"connectionId": "conn-dyn", "type": "yesterday"}, func(string, any) {})
	if err != nil {
		t.Fatalf("my/dynamics yesterday failed: %v", err)
	}
	raw2, _ := json.Marshal(res2)
	if !strings.Contains(string(raw2), `"total":0`) || !strings.Contains(string(raw2), `"groups":[]`) {
		t.Fatalf("unexpected dynamics yesterday result: %s", raw2)
	}
}

func TestMessagesListMarkReadAndDelete(t *testing.T) {
	var (
		sawUnreadCount bool
		sawDropmenu    bool
		sawReadOne     bool
		sawReadAll     bool
		sawMarkUnread  bool
		sawDelAllRead  bool
		sawDelOne      bool
	)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php/v1/tokens":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"token":"tok-msg"}`))
			return
		case "/api.php/v1/user":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"profile":{"id":14,"account":"dev1","realname":"Dev One","role":{"code":"dev","name":"研发"}}}`))
			return
		case "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "my" && f == "todo" {
				inner, _ := json.Marshal(map[string]any{"todos": []any{}, "account": "dev1", "users": map[string]string{"dev1": "Dev One", "alice": "Alice"}})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "message" && f == "ajaxGetMessage" {
				if strings.HasPrefix(r.URL.RawQuery, "m=message&f=ajaxGetMessage&windowBlur=0&t=json") {
					sawUnreadCount = true
				}
				_, _ = w.Write([]byte(`{"newCount":3,"showCount":1}`))
				return
			}
			if m == "message" && f == "ajaxGetDropmenu" {
				if strings.HasPrefix(r.URL.RawQuery, "m=message&f=ajaxGetDropmenu&active=unread&t=json") {
					sawDropmenu = true
					inner, _ := json.Marshal(map[string]any{
						"title":       "",
						"active":      "unread",
						"unreadCount": 2,
						"unreadMessages": map[string]any{
							"2026-12-26": []map[string]any{
								{
									"id":          101,
									"objectType":  "message",
									"objectID":    0,
									"action":      9001,
									"data":        `Alice created task <a data-url="http://mock.local/index.php?m=task&f=view&id=501" href="###" onclick="clickMessage(this)">[#501::Fix login timeout]</a>`,
									"createdBy":   "alice",
									"createdDate": "2026-12-26 12:58:00",
									"status":      "wait",
									"showTime":    "12-26 12:58",
								},
							},
							"2026-12-28": []map[string]any{
								{
									"id":          102,
									"objectType":  "message",
									"objectID":    0,
									"action":      9002,
									"data":        `Alice edited story <a data-url="http://mock.local/index.php?m=story&f=view&id=602" href="###" onclick="clickMessage(this)">[#602::Optimize export list]</a>`,
									"createdBy":   "alice",
									"createdDate": "2026-12-28 14:23:39",
									"status":      "wait",
									"showTime":    "1小时前",
								},
							},
						},
						"allMessages": map[string]any{
							"2026-12-28": []map[string]any{{"id": 102}},
							"2026-12-26": []map[string]any{{"id": 101}},
							"2026-12-20": []map[string]any{{"id": 99}},
						},
						"pager": nil,
					})
					_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
					return
				}
				// Empty unread list serialized as PHP [] array.
				inner, _ := json.Marshal(map[string]any{
					"title":          "",
					"active":         "all",
					"unreadCount":    0,
					"unreadMessages": []any{},
					"allMessages":    []any{},
					"pager":          nil,
				})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "message" && f == "ajaxMarkRead" {
				if strings.HasPrefix(r.URL.RawQuery, "m=message&f=ajaxMarkRead&messageID=101&t=json") {
					sawReadOne = true
				}
				if strings.HasPrefix(r.URL.RawQuery, "m=message&f=ajaxMarkRead&messageID=all&t=json") {
					sawReadAll = true
				}
				_, _ = w.Write([]byte(`success`))
				return
			}
			if m == "message" && f == "ajaxMarkUnread" {
				if strings.HasPrefix(r.URL.RawQuery, "m=message&f=ajaxMarkUnread&messageID=101&t=json") {
					sawMarkUnread = true
				}
				_, _ = w.Write([]byte(`"success"`))
				return
			}
			if m == "message" && f == "ajaxDelete" {
				if strings.HasPrefix(r.URL.RawQuery, "m=message&f=ajaxDelete&messageID=allread&t=json") {
					sawDelAllRead = true
				}
				if strings.HasPrefix(r.URL.RawQuery, "m=message&f=ajaxDelete&messageID=101&t=json") {
					sawDelOne = true
				}
				_, _ = w.Write([]byte(`1`))
				return
			}
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	u, _ := url.Parse(srv.URL)
	port, _ := strconv.Atoi(u.Port())

	h := NewHandler()
	params := map[string]any{
		"connection": map[string]any{
			"id":              "conn-msg",
			"name":            "Msg ZenTao",
			"host":            u.Hostname(),
			"port":            float64(port),
			"username":        "dev1",
			"password":        "pw",
			"external_config": map[string]any{"scheme": "http", "context_path": "/"},
		},
	}
	if _, err := h.Dispatch("connection/connect", params, func(string, any) {}); err != nil {
		t.Fatalf("connect failed: %v", err)
	}

	// 1. Unread count
	cntRes, err := h.Dispatch("zentao/messages/unreadCount", map[string]any{"connectionId": "conn-msg"}, func(string, any) {})
	if err != nil {
		t.Fatalf("unreadCount failed: %v", err)
	}
	cntRaw, _ := json.Marshal(cntRes)
	if !strings.Contains(string(cntRaw), `"unreadCount":3`) || !strings.Contains(string(cntRaw), `"showCount":1`) {
		t.Fatalf("unexpected unreadCount result: %s", cntRaw)
	}

	// 2. List unread messages (parsed object links, sorted desc, no onclick)
	listRes, err := h.Dispatch("zentao/messages/list", map[string]any{"connectionId": "conn-msg", "tab": "unread"}, func(string, any) {})
	if err != nil {
		t.Fatalf("messages/list unread failed: %v", err)
	}
	listRaw, _ := json.Marshal(listRes)
	listStr := string(listRaw)
	if !strings.Contains(listStr, `"objectType":"story"`) || !strings.Contains(listStr, `"objectID":602`) ||
		!strings.Contains(listStr, `"objectType":"task"`) || !strings.Contains(listStr, `"objectID":501`) ||
		!strings.Contains(listStr, `"allCount":3`) || strings.Contains(listStr, "onclick") ||
		strings.Index(listStr, "2026-12-28") > strings.Index(listStr, "2026-12-26") {
		t.Fatalf("unexpected messages/list result: %s", listStr)
	}

	// 3. Empty PHP array handling on tab=all
	emptyRes, err := h.Dispatch("zentao/messages/list", map[string]any{"connectionId": "conn-msg", "tab": "all"}, func(string, any) {})
	if err != nil {
		t.Fatalf("messages/list empty failed: %v", err)
	}
	emptyRaw, _ := json.Marshal(emptyRes)
	if !strings.Contains(string(emptyRaw), `"total":0`) || !strings.Contains(string(emptyRaw), `"groups":[]`) {
		t.Fatalf("unexpected empty messages/list result: %s", emptyRaw)
	}

	// 4. Mark read / unread / delete
	if _, err := h.Dispatch("zentao/messages/markRead", map[string]any{"connectionId": "conn-msg", "id": 101}, func(string, any) {}); err != nil {
		t.Fatalf("markRead single failed: %v", err)
	}
	if _, err := h.Dispatch("zentao/messages/markRead", map[string]any{"connectionId": "conn-msg", "all": true}, func(string, any) {}); err != nil {
		t.Fatalf("markRead all failed: %v", err)
	}
	if _, err := h.Dispatch("zentao/messages/markRead", map[string]any{"connectionId": "conn-msg", "id": 101, "unread": true}, func(string, any) {}); err != nil {
		t.Fatalf("markUnread single failed: %v", err)
	}
	if _, err := h.Dispatch("zentao/messages/delete", map[string]any{"connectionId": "conn-msg", "scope": "allread"}, func(string, any) {}); err != nil {
		t.Fatalf("delete allread failed: %v", err)
	}
	if _, err := h.Dispatch("zentao/messages/delete", map[string]any{"connectionId": "conn-msg", "scope": "single", "id": 101}, func(string, any) {}); err != nil {
		t.Fatalf("delete single failed: %v", err)
	}

	if !sawUnreadCount || !sawDropmenu || !sawReadOne || !sawReadAll || !sawMarkUnread || !sawDelAllRead || !sawDelOne {
		t.Fatalf("missing expected endpoint calls: count=%v drop=%v r1=%v rAll=%v un=%v delRead=%v del1=%v",
			sawUnreadCount, sawDropmenu, sawReadOne, sawReadAll, sawMarkUnread, sawDelAllRead, sawDelOne)
	}
}

func TestTaskCloseAndFinishTransitions(t *testing.T) {
	var (
		sawCloseOnlyBody bool
		sawCloseReferer  bool
		sawCloseComment  bool
		sawFinishFields  bool
	)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php/v1/tokens":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"token":"tok-task"}`))
			return
		case "/api.php/v1/user":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"profile":{"id":14,"account":"dev1","realname":"Dev One","role":{"code":"dev","name":"研发"}}}`))
			return
		case "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "my" && f == "todo" {
				inner, _ := json.Marshal(map[string]any{"todos": []any{}, "account": "dev1"})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "task" && f == "close" {
				taskID := r.URL.Query().Get("taskID")
				if err := r.ParseForm(); err != nil {
					t.Errorf("parse close form: %v", err)
				}
				if taskID == "1" {
					sawCloseOnlyBody = r.URL.Query().Get("onlybody") == "yes"
					sawCloseReferer = strings.Contains(r.Header.Get("Referer"), "/index.php")
					_, sawCloseComment = r.PostForm["comment"]
					_ = json.NewEncoder(w).Encode(map[string]any{"result": "success"})
					return
				}
				if taskID == "2" {
					// Simulate ZenTao returning the GET view JSON when status/permission rejects close.
					inner, _ := json.Marshal(map[string]any{"task": map[string]any{"id": 2, "status": "doing"}})
					_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
					return
				}
				if taskID == "3" {
					// Simulate ZenTao JS alert permission failure.
					_, _ = w.Write([]byte(`<script>alert('没有关闭权限');</script>`))
					return
				}
			}
			if m == "task" && f == "finish" {
				if err := r.ParseForm(); err != nil {
					t.Errorf("parse finish form: %v", err)
				}
				_, hasCur := r.PostForm["currentConsumed"]
				_, hasComment := r.PostForm["comment"]
				sawFinishFields = hasCur &&
					hasComment &&
					r.PostForm.Get("left") == "0" &&
					r.PostForm.Get("realStarted") != "" &&
					r.PostForm.Get("finishedDate") != ""
				_ = json.NewEncoder(w).Encode(map[string]any{"result": "success"})
				return
			}
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	u, _ := url.Parse(srv.URL)
	port, _ := strconv.Atoi(u.Port())

	h := NewHandler()
	params := map[string]any{
		"connection": map[string]any{
			"id":              "conn-task",
			"name":            "Task ZenTao",
			"host":            u.Hostname(),
			"port":            float64(port),
			"username":        "dev1",
			"password":        "pw",
			"external_config": map[string]any{"scheme": "http", "context_path": "/"},
		},
	}
	if _, err := h.Dispatch("connection/connect", params, func(string, any) {}); err != nil {
		t.Fatalf("connect failed: %v", err)
	}

	// 1. Valid close with empty comment must send comment=, onlybody=yes, and Referer.
	if _, err := h.Dispatch("zentao/tasks/transition", map[string]any{"connectionId": "conn-task", "id": 1, "action": "close"}, func(string, any) {}); err != nil {
		t.Fatalf("task close #1 failed: %v", err)
	}
	if !sawCloseOnlyBody || !sawCloseReferer || !sawCloseComment {
		t.Fatalf("expected onlybody=%v referer=%v commentKey=%v", sawCloseOnlyBody, sawCloseReferer, sawCloseComment)
	}

	// 2. Unmutated view JSON must report an explicit error instead of false success.
	if _, err := h.Dispatch("zentao/tasks/transition", map[string]any{"connectionId": "conn-task", "id": 2, "action": "close"}, func(string, any) {}); err == nil || !strings.Contains(err.Error(), "doing") {
		t.Fatalf("expected explicit status error for task close #2, got: %v", err)
	}

	// 3. JS alert HTML must surface the ZenTao message.
	if _, err := h.Dispatch("zentao/tasks/transition", map[string]any{"connectionId": "conn-task", "id": 3, "action": "close"}, func(string, any) {}); err == nil || !strings.Contains(err.Error(), "没有关闭权限") {
		t.Fatalf("expected alert error for task close #3, got: %v", err)
	}

	// 4. Finish must populate required ZenTao 20.4 fields.
	if _, err := h.Dispatch("zentao/tasks/transition", map[string]any{"connectionId": "conn-task", "id": 4, "action": "finish", "consumed": 1.5}, func(string, any) {}); err != nil {
		t.Fatalf("task finish #4 failed: %v", err)
	}
	if !sawFinishFields {
		t.Fatalf("expected finish form to include currentConsumed, realStarted, finishedDate, left=0, comment")
	}
}

func TestTaskStartAndRestartPreserveAssignee(t *testing.T) {
	var lastStartForm url.Values
	var lastRestartForm url.Values
	var lastFinishForm url.Values

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/api.php/v1/tokens":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"token":"tok-assign"}`))
			return
		case r.URL.Path == "/api.php/v1/user":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"profile":{"id":14,"account":"dev1","realname":"Dev One","role":{"code":"dev","name":"研发"}}}`))
			return
		case r.URL.Path == "/api.php/v1/tasks/102":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"id":102,"name":"Task 102","status":"wait","assignedTo":{"account":"bob","realname":"Bob"}}`))
			return
		case r.URL.Path == "/api.php/v1/tasks/103":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"id":103,"name":"Task 103","status":"pause","assignedTo":{"account":"carol","realname":"Carol"}}`))
			return
		case r.URL.Path == "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "my" && f == "todo" {
				inner, _ := json.Marshal(map[string]any{"todos": []any{}, "account": "dev1"})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "task" && f == "start" {
				if err := r.ParseForm(); err != nil {
					t.Errorf("parse start form: %v", err)
				}
				lastStartForm = r.PostForm
				_ = json.NewEncoder(w).Encode(map[string]any{"result": "success"})
				return
			}
			if m == "task" && f == "restart" {
				if err := r.ParseForm(); err != nil {
					t.Errorf("parse restart form: %v", err)
				}
				lastRestartForm = r.PostForm
				_ = json.NewEncoder(w).Encode(map[string]any{"result": "success"})
				return
			}
			if m == "task" && f == "finish" {
				if err := r.ParseForm(); err != nil {
					t.Errorf("parse finish form: %v", err)
				}
				lastFinishForm = r.PostForm
				_ = json.NewEncoder(w).Encode(map[string]any{"result": "success"})
				return
			}
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	u, _ := url.Parse(srv.URL)
	port, _ := strconv.Atoi(u.Port())

	h := NewHandler()
	params := map[string]any{
		"connection": map[string]any{
			"id":              "conn-assign",
			"name":            "Assign ZenTao",
			"host":            u.Hostname(),
			"port":            float64(port),
			"username":        "dev1",
			"password":        "pw",
			"external_config": map[string]any{"scheme": "http", "context_path": "/"},
		},
	}
	if _, err := h.Dispatch("connection/connect", params, func(string, any) {}); err != nil {
		t.Fatalf("connect failed: %v", err)
	}

	// 1. Start with explicit assignedTo sends assignedTo=alice.
	if _, err := h.Dispatch("zentao/tasks/transition", map[string]any{
		"connectionId": "conn-assign",
		"id":           101,
		"action":       "start",
		"assignedTo":   "alice",
		"consumed":     0,
		"left":         4,
		"comment":      "starting",
	}, func(string, any) {}); err != nil {
		t.Fatalf("start explicit failed: %v", err)
	}
	if lastStartForm.Get("assignedTo") != "alice" || lastStartForm.Get("realStarted") == "" {
		t.Fatalf("unexpected start explicit form: %+v", lastStartForm)
	}

	// 2. Start WITHOUT explicit assignedTo preserves task's current assignee (bob).
	if _, err := h.Dispatch("zentao/tasks/transition", map[string]any{
		"connectionId": "conn-assign",
		"id":           102,
		"action":       "start",
		"left":         2,
	}, func(string, any) {}); err != nil {
		t.Fatalf("start fallback failed: %v", err)
	}
	if lastStartForm.Get("assignedTo") != "bob" || lastStartForm.Get("realStarted") == "" {
		t.Fatalf("expected start fallback assignedTo=bob, got: %+v", lastStartForm)
	}

	// 3. Restart preserves task's current assignee (carol) and sets realStarted.
	if _, err := h.Dispatch("zentao/tasks/transition", map[string]any{
		"connectionId": "conn-assign",
		"id":           103,
		"action":       "restart",
		"left":         3,
	}, func(string, any) {}); err != nil {
		t.Fatalf("restart fallback failed: %v", err)
	}
	if lastRestartForm.Get("assignedTo") != "carol" || lastRestartForm.Get("realStarted") == "" {
		t.Fatalf("expected restart fallback assignedTo=carol with realStarted, got: %+v", lastRestartForm)
	}

	// 4. Finish without explicit assignedTo falls back to cached profile (dev1).
	if _, err := h.Dispatch("zentao/tasks/transition", map[string]any{
		"connectionId": "conn-assign",
		"id":           104,
		"action":       "finish",
		"consumed":     1,
	}, func(string, any) {}); err != nil {
		t.Fatalf("finish fallback failed: %v", err)
	}
	if lastFinishForm.Get("assignedTo") != "dev1" {
		t.Fatalf("expected finish fallback assignedTo=dev1, got: %+v", lastFinishForm)
	}
}

func TestGenerateWorkReportAndAssignedFilter(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php/v1/tokens":
			_, _ = w.Write([]byte(`{"token":"tok-wr"}`))
			return
		case "/api.php/v1/user":
			_, _ = w.Write([]byte(`{"profile":{"id":14,"account":"dev1","realname":"Dev One","role":{"code":"dev","name":"研发"}}}`))
			return
		case "/index.php":
			m := r.URL.Query().Get("m")
			f := r.URL.Query().Get("f")
			if m == "my" && f == "todo" {
				inner, _ := json.Marshal(map[string]any{"todos": []any{}, "account": "dev1"})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "my" && f == "dynamic" {
				inner, _ := json.Marshal(map[string]any{
					"type":     "thisMonth",
					"recTotal": 3,
					"users":    map[string]string{"dev1": "Dev One"},
					"dateGroups": map[string]any{
						"2026-12-28": []map[string]any{
							{"id": 22, "objectType": "task", "objectID": 301, "actor": "dev1", "action": "finished", "actionLabel": "完成了", "objectLabel": "任务", "objectName": "Ship v0.1.1", "time": "16:00", "originalDate": "2026-12-28 16:00:00"},
							{"id": 21, "objectType": "task", "objectID": 301, "actor": "dev1", "action": "started", "actionLabel": "开始了", "objectLabel": "任务", "objectName": "Ship v0.1.1", "time": "10:00", "originalDate": "2026-12-28 10:00:00"},
							{"id": 20, "objectType": "bug", "objectID": 88, "actor": "dev1", "action": "resolved", "actionLabel": "解决了", "objectLabel": "Bug", "objectName": "Fix close error", "time": "15:00", "originalDate": "2026-12-28 15:00:00"},
						},
					},
				})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
			if m == "my" && f == "work" {
				inner, _ := json.Marshal(map[string]any{
					"tasks": []map[string]any{
						{"id": 301, "name": "Ship v0.1.1", "status": "done", "consumed": 4},
						{"id": 302, "name": "Write docs", "status": "doing", "consumed": 1},
					},
					"todoCount": map[string]int{"task": 2},
				})
				_ = json.NewEncoder(w).Encode(map[string]any{"status": "success", "data": string(inner)})
				return
			}
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	u, _ := url.Parse(srv.URL)
	port, _ := strconv.Atoi(u.Port())

	h := NewHandler()
	params := map[string]any{
		"connection": map[string]any{
			"id":              "conn-wr",
			"name":            "WR ZenTao",
			"host":            u.Hostname(),
			"port":            float64(port),
			"username":        "dev1",
			"password":        "pw",
			"external_config": map[string]any{"scheme": "http", "context_path": "/"},
		},
	}
	if _, err := h.Dispatch("connection/connect", params, func(string, any) {}); err != nil {
		t.Fatalf("connect failed: %v", err)
	}

	// Task #301 had both started and finished events: grouped report must promote it to completedTasks only.
	wrRes, err := h.Dispatch("zentao/my/workReport", map[string]any{
		"connectionId": "conn-wr",
		"period":       "thisMonth",
		"format":       "plain",
	}, func(string, any) {})
	if err != nil {
		t.Fatalf("workReport failed: %v", err)
	}
	wrRaw, _ := json.Marshal(wrRes)
	wrStr := string(wrRaw)
	if !strings.Contains(wrStr, `"completedTasks":1`) ||
		!strings.Contains(wrStr, `"resolvedBugs":1`) ||
		!strings.Contains(wrStr, `"activeTasks":0`) ||
		!strings.Contains(wrStr, `"totalConsumedHours":4`) {
		t.Fatalf("unexpected workReport stats/body: %s", wrStr)
	}

	// Filtered my/work must return only matching status/keyword.
	workRes, err := h.Dispatch("zentao/my/work", map[string]any{
		"connectionId": "conn-wr",
		"kind":         "task",
		"status":       "doing",
		"keyword":      "docs",
	}, func(string, any) {})
	if err != nil {
		t.Fatalf("filtered my/work failed: %v", err)
	}
	workRaw, _ := json.Marshal(workRes)
	if !strings.Contains(string(workRaw), "Write docs") || strings.Contains(string(workRaw), "Ship v0.1.1") {
		t.Fatalf("unexpected filtered my/work result: %s", workRaw)
	}
}
