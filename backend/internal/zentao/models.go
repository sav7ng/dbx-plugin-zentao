package zentao

import (
	"bytes"
	"encoding/json"
	"strconv"
	"strings"
)

// FlexInt decodes JSON integers, numeric strings ("12"), floats, booleans, or null.
type FlexInt int

func (fi *FlexInt) UnmarshalJSON(data []byte) error {
	d := bytes.TrimSpace(data)
	if len(d) == 0 || bytes.Equal(d, []byte("null")) || bytes.Equal(d, []byte(`""`)) || bytes.Equal(d, []byte("[]")) || bytes.Equal(d, []byte("{}")) {
		*fi = 0
		return nil
	}
	if d[0] == '"' {
		var s string
		if err := json.Unmarshal(d, &s); err != nil {
			*fi = 0
			return nil
		}
		s = strings.TrimSpace(s)
		if s == "" {
			*fi = 0
			return nil
		}
		if n, err := strconv.Atoi(s); err == nil {
			*fi = FlexInt(n)
			return nil
		}
		if f, err := strconv.ParseFloat(s, 64); err == nil {
			*fi = FlexInt(int(f))
			return nil
		}
		*fi = 0
		return nil
	}
	var n int
	if err := json.Unmarshal(d, &n); err == nil {
		*fi = FlexInt(n)
		return nil
	}
	var f float64
	if err := json.Unmarshal(d, &f); err == nil {
		*fi = FlexInt(int(f))
		return nil
	}
	*fi = 0
	return nil
}

// FlexFloat decodes JSON numbers, numeric strings ("3.5"), or null/empty.
type FlexFloat float64

func (ff *FlexFloat) UnmarshalJSON(data []byte) error {
	d := bytes.TrimSpace(data)
	if len(d) == 0 || bytes.Equal(d, []byte("null")) || bytes.Equal(d, []byte(`""`)) || bytes.Equal(d, []byte("[]")) {
		*ff = 0
		return nil
	}
	if d[0] == '"' {
		var s string
		if err := json.Unmarshal(d, &s); err != nil {
			*ff = 0
			return nil
		}
		s = strings.TrimSpace(s)
		s = strings.TrimRight(s, "hH")
		s = strings.TrimSpace(s)
		if s == "" {
			*ff = 0
			return nil
		}
		if f, err := strconv.ParseFloat(s, 64); err == nil {
			*ff = FlexFloat(f)
			return nil
		}
		*ff = 0
		return nil
	}
	var f float64
	if err := json.Unmarshal(d, &f); err == nil {
		*ff = FlexFloat(f)
		return nil
	}
	*ff = 0
	return nil
}

// FlexString decodes strings, numbers, booleans, objects ({code,name,...}), or null into a string.
// For objects it prefers canonical code before display name.
type FlexString string

func (fs *FlexString) UnmarshalJSON(data []byte) error {
	d := bytes.TrimSpace(data)
	if len(d) == 0 || bytes.Equal(d, []byte("null")) || bytes.Equal(d, []byte("[]")) || bytes.Equal(d, []byte("{}")) {
		*fs = ""
		return nil
	}
	if d[0] == '"' {
		var s string
		if err := json.Unmarshal(d, &s); err == nil {
			*fs = FlexString(s)
			return nil
		}
	}
	if d[0] == '{' {
		var obj struct {
			Code  string `json:"code"`
			Name  string `json:"name"`
			Title string `json:"title"`
			Label string `json:"label"`
			Value string `json:"value"`
		}
		if err := json.Unmarshal(d, &obj); err == nil {
			for _, v := range []string{obj.Code, obj.Name, obj.Title, obj.Label, obj.Value} {
				if trimmed := strings.TrimSpace(v); trimmed != "" {
					*fs = FlexString(trimmed)
					return nil
				}
			}
			*fs = ""
			return nil
		}
	}
	*fs = FlexString(strings.Trim(string(d), `"`))
	return nil
}

// FlexLabel decodes human-readable fields that ZenTao 20.4 may return as either a
// plain string or an object like {"code":"dev","name":"研发"}. It prefers name/title/label over code.
type FlexLabel string

func (fl *FlexLabel) UnmarshalJSON(data []byte) error {
	d := bytes.TrimSpace(data)
	if len(d) == 0 || bytes.Equal(d, []byte("null")) || bytes.Equal(d, []byte("[]")) || bytes.Equal(d, []byte("{}")) {
		*fl = ""
		return nil
	}
	if d[0] == '"' {
		var s string
		if err := json.Unmarshal(d, &s); err == nil {
			*fl = FlexLabel(s)
			return nil
		}
	}
	if d[0] == '{' {
		var obj struct {
			Name  string `json:"name"`
			Title string `json:"title"`
			Label string `json:"label"`
			Code  string `json:"code"`
			Value string `json:"value"`
		}
		if err := json.Unmarshal(d, &obj); err == nil {
			for _, v := range []string{obj.Name, obj.Title, obj.Label, obj.Code, obj.Value} {
				if trimmed := strings.TrimSpace(v); trimmed != "" {
					*fl = FlexLabel(trimmed)
					return nil
				}
			}
			*fl = ""
			return nil
		}
	}
	*fl = FlexLabel(strings.Trim(string(d), `"`))
	return nil
}

// FlexUser normalizes ZenTao user references which may be a plain account string,
// an empty string/array, or an object {id, account, realname}.
type FlexUser struct {
	ID       FlexInt `json:"id,omitempty"`
	Account  string  `json:"account"`
	Realname string  `json:"realname,omitempty"`
}

func (fu *FlexUser) UnmarshalJSON(data []byte) error {
	d := bytes.TrimSpace(data)
	if len(d) == 0 || bytes.Equal(d, []byte("null")) || bytes.Equal(d, []byte(`""`)) || bytes.Equal(d, []byte("[]")) {
		*fu = FlexUser{}
		return nil
	}
	if d[0] == '"' {
		var s string
		if err := json.Unmarshal(d, &s); err == nil {
			s = strings.TrimSpace(s)
			if s == "0" || s == "closed" {
				*fu = FlexUser{Account: s}
				return nil
			}
			*fu = FlexUser{Account: s}
			return nil
		}
	}
	if d[0] == '{' {
		type rawUser struct {
			ID       FlexInt    `json:"id"`
			Account  FlexString `json:"account"`
			Realname FlexString `json:"realname"`
			Name     FlexString `json:"name"`
		}
		var ru rawUser
		if err := json.Unmarshal(d, &ru); err == nil {
			rn := string(ru.Realname)
			if rn == "" {
				rn = string(ru.Name)
			}
			*fu = FlexUser{
				ID:       ru.ID,
				Account:  string(ru.Account),
				Realname: rn,
			}
			return nil
		}
	}
	*fu = FlexUser{}
	return nil
}

func (fu FlexUser) Display() string {
	if strings.TrimSpace(fu.Realname) != "" {
		return fu.Realname
	}
	return fu.Account
}

// FlexBool handles booleans, 0/1 ints, and "0"/"1"/"true"/"false" strings.
type FlexBool bool

func (fb *FlexBool) UnmarshalJSON(data []byte) error {
	d := bytes.TrimSpace(data)
	switch string(d) {
	case "true", "1", `"1"`, `"true"`, `"yes"`:
		*fb = true
	default:
		*fb = false
	}
	return nil
}

// FlexAccountList decodes ZenTao account lists (e.g. mailto) which may arrive
// as a comma-separated string (",alice, bob,"), an array of strings, an array
// of user objects, or empty/null values.
type FlexAccountList []string

func (fal *FlexAccountList) UnmarshalJSON(data []byte) error {
	d := bytes.TrimSpace(data)
	if len(d) == 0 || bytes.Equal(d, []byte("null")) || bytes.Equal(d, []byte(`""`)) || bytes.Equal(d, []byte("[]")) || bytes.Equal(d, []byte("{}")) {
		*fal = nil
		return nil
	}
	seen := map[string]bool{}
	out := make([]string, 0)
	add := func(acc string) {
		acc = strings.TrimSpace(acc)
		if acc == "" || acc == "0" || seen[acc] {
			return
		}
		seen[acc] = true
		out = append(out, acc)
	}
	if d[0] == '"' {
		var s string
		if err := json.Unmarshal(d, &s); err != nil {
			*fal = nil
			return nil
		}
		for _, part := range strings.Split(s, ",") {
			add(part)
		}
		if len(out) == 0 {
			*fal = nil
			return nil
		}
		*fal = out
		return nil
	}
	if d[0] == '[' {
		var rawItems []json.RawMessage
		if err := json.Unmarshal(d, &rawItems); err != nil {
			*fal = nil
			return nil
		}
		for _, item := range rawItems {
			it := bytes.TrimSpace(item)
			if len(it) == 0 {
				continue
			}
			if it[0] == '"' {
				var s string
				if json.Unmarshal(it, &s) == nil {
					add(s)
				}
				continue
			}
			if it[0] == '{' {
				var u FlexUser
				if json.Unmarshal(it, &u) == nil {
					add(u.Account)
				}
			}
		}
		if len(out) == 0 {
			*fal = nil
			return nil
		}
		*fal = out
		return nil
	}
	*fal = nil
	return nil
}

// FlexibleSlice handles ZenTao returning either a JSON array `[...]` or a
// PHP-encoded associative map `{"1": {...}, "2": {...}}` or `null`/`""`.
func DecodeFlexibleList[T any](raw json.RawMessage) []T {
	d := bytes.TrimSpace(raw)
	if len(d) == 0 || bytes.Equal(d, []byte("null")) || bytes.Equal(d, []byte(`""`)) {
		return []T{}
	}
	if d[0] == '[' {
		var list []T
		if err := json.Unmarshal(d, &list); err == nil {
			if list == nil {
				return []T{}
			}
			return list
		}
		return []T{}
	}
	if d[0] == '{' {
		var objMap map[string]T
		if err := json.Unmarshal(d, &objMap); err == nil {
			out := make([]T, 0, len(objMap))
			for _, v := range objMap {
				out = append(out, v)
			}
			return out
		}
	}
	return []T{}
}

// DecodeStringMap safely decodes ZenTao {"account": "realname"} maps even when
// PHP serializes an empty array as `[]`.
func DecodeStringMap(raw json.RawMessage) map[string]string {
	d := bytes.TrimSpace(raw)
	if len(d) == 0 || d[0] != '{' {
		return map[string]string{}
	}
	var m map[string]FlexString
	if err := json.Unmarshal(d, &m); err != nil {
		return map[string]string{}
	}
	out := make(map[string]string, len(m))
	for k, v := range m {
		out[k] = string(v)
	}
	return out
}

// --- Normalized Domain Models ---

type UserProfile struct {
	ID       int               `json:"id"`
	Account  string            `json:"account"`
	Realname string            `json:"realname"`
	Role     string            `json:"role,omitempty"`
	Dept     int               `json:"dept,omitempty"`
	Email    string            `json:"email,omitempty"`
	Admin    bool              `json:"admin"`
	View     map[string]string `json:"view,omitempty"`
}

type UserSummary struct {
	ID       int    `json:"id"`
	Account  string `json:"account"`
	Realname string `json:"realname"`
	Role     string `json:"role,omitempty"`
	Dept     int    `json:"dept,omitempty"`
	Email    string `json:"email,omitempty"`
}

type Product struct {
	ID           int    `json:"id"`
	Name         string `json:"name"`
	Code         string `json:"code"`
	Status       string `json:"status"`
	Type         string `json:"type,omitempty"`
	Desc         string `json:"desc,omitempty"`
	PO           string `json:"po,omitempty"`
	QD           string `json:"qd,omitempty"`
	RD           string `json:"rd,omitempty"`
	ActiveStories int   `json:"activeStories,omitempty"`
	ActiveBugs   int    `json:"activeBugs,omitempty"`
}

type ProductPlan struct {
	ID      int    `json:"id"`
	Product int    `json:"product"`
	Title   string `json:"title"`
	Begin   string `json:"begin,omitempty"`
	End     string `json:"end,omitempty"`
	Desc    string `json:"desc,omitempty"`
	Parent  int    `json:"parent,omitempty"`
}

type Story struct {
	ID           int            `json:"id"`
	Product      int            `json:"product"`
	Module       int            `json:"module,omitempty"`
	Plan         string         `json:"plan,omitempty"`
	Title        string         `json:"title"`
	Spec         string         `json:"spec,omitempty"`
	Verify       string         `json:"verify,omitempty"`
	Status       string         `json:"status"`
	Stage        string         `json:"stage,omitempty"`
	Category     string         `json:"category,omitempty"`
	Pri          int            `json:"pri"`
	Estimate     float64        `json:"estimate"`
	Source       string         `json:"source,omitempty"`
	SourceNote   string         `json:"sourceNote,omitempty"`
	Keywords     string         `json:"keywords,omitempty"`
	Version      int            `json:"version,omitempty"`
	OpenedBy     string         `json:"openedBy,omitempty"`
	OpenedDate   string         `json:"openedDate,omitempty"`
	AssignedTo   string         `json:"assignedTo,omitempty"`
	AssignedName string         `json:"assignedName,omitempty"`
	Actions      []ActionRecord `json:"actions,omitempty"`
}

type Project struct {
	ID          int     `json:"id"`
	Name        string  `json:"name"`
	Code        string  `json:"code"`
	Model       string  `json:"model,omitempty"`
	Status      string  `json:"status"`
	Begin       string  `json:"begin,omitempty"`
	End         string  `json:"end,omitempty"`
	PM          string  `json:"pm,omitempty"`
	Desc        string  `json:"desc,omitempty"`
	Progress    float64 `json:"progress,omitempty"`
	TotalEstimate float64 `json:"totalEstimate,omitempty"`
	TotalConsumed float64 `json:"totalConsumed,omitempty"`
	TotalLeft     float64 `json:"totalLeft,omitempty"`
}

type Execution struct {
	ID            int     `json:"id"`
	Project       int     `json:"project"`
	Name          string  `json:"name"`
	Code          string  `json:"code,omitempty"`
	Type          string  `json:"type,omitempty"`
	Status        string  `json:"status"`
	Begin         string  `json:"begin,omitempty"`
	End           string  `json:"end,omitempty"`
	Days          int     `json:"days,omitempty"`
	PM            string  `json:"pm,omitempty"`
	Desc          string  `json:"desc,omitempty"`
	TotalEstimate float64 `json:"totalEstimate,omitempty"`
	TotalConsumed float64 `json:"totalConsumed,omitempty"`
	TotalLeft     float64 `json:"totalLeft,omitempty"`
	Progress      float64 `json:"progress,omitempty"`
}

type Build struct {
	ID        int    `json:"id"`
	Project   int    `json:"project,omitempty"`
	Execution int    `json:"execution,omitempty"`
	Product   int    `json:"product,omitempty"`
	Name      string `json:"name"`
	Builder   string `json:"builder,omitempty"`
	Date      string `json:"date,omitempty"`
	SCMPath   string `json:"scmPath,omitempty"`
	FilePath  string `json:"filePath,omitempty"`
	Desc      string `json:"desc,omitempty"`
}

type Task struct {
	ID           int            `json:"id"`
	Project      int            `json:"project,omitempty"`
	Execution    int            `json:"execution"`
	Module       int            `json:"module,omitempty"`
	Story        int            `json:"story,omitempty"`
	FromBug      int            `json:"fromBug,omitempty"`
	Parent       int            `json:"parent,omitempty"`
	Name         string         `json:"name"`
	Type         string         `json:"type"`
	Status       string         `json:"status"`
	Pri          int            `json:"pri"`
	Estimate     float64        `json:"estimate"`
	Consumed     float64        `json:"consumed"`
	Left         float64        `json:"left"`
	Deadline     string         `json:"deadline,omitempty"`
	EstStarted   string         `json:"estStarted,omitempty"`
	RealStarted  string         `json:"realStarted,omitempty"`
	Desc         string         `json:"desc,omitempty"`
	Keywords     string         `json:"keywords,omitempty"`
	Mailto       []string       `json:"mailto,omitempty"`
	Mode         string         `json:"mode,omitempty"`
	Progress     float64        `json:"progress,omitempty"`
	OpenedBy     string         `json:"openedBy,omitempty"`
	OpenedDate   string         `json:"openedDate,omitempty"`
	AssignedTo   string         `json:"assignedTo,omitempty"`
	AssignedName string         `json:"assignedName,omitempty"`
	FinishedBy   string         `json:"finishedBy,omitempty"`
	FinishedDate string         `json:"finishedDate,omitempty"`
	ClosedBy     string         `json:"closedBy,omitempty"`
	ClosedDate   string         `json:"closedDate,omitempty"`
	Efforts      []EffortRecord `json:"efforts,omitempty"`
	Actions      []ActionRecord `json:"actions,omitempty"`
}

type Bug struct {
	ID            int            `json:"id"`
	Product       int            `json:"product"`
	Project       int            `json:"project,omitempty"`
	Execution     int            `json:"execution,omitempty"`
	Module        int            `json:"module,omitempty"`
	Story         int            `json:"story,omitempty"`
	Task          int            `json:"task,omitempty"`
	Title         string         `json:"title"`
	Severity      int            `json:"severity"`
	Pri           int            `json:"pri"`
	Type          string         `json:"type"`
	Status        string         `json:"status"`
	Confirmed     bool           `json:"confirmed"`
	OS            string         `json:"os,omitempty"`
	Browser       string         `json:"browser,omitempty"`
	Steps         string         `json:"steps,omitempty"`
	Keywords      string         `json:"keywords,omitempty"`
	Deadline      string         `json:"deadline,omitempty"`
	OpenedBuild   string         `json:"openedBuild,omitempty"`
	ResolvedBuild string         `json:"resolvedBuild,omitempty"`
	Resolution    string         `json:"resolution,omitempty"`
	OpenedBy      string         `json:"openedBy,omitempty"`
	OpenedDate    string         `json:"openedDate,omitempty"`
	AssignedTo    string         `json:"assignedTo,omitempty"`
	AssignedName  string         `json:"assignedName,omitempty"`
	ResolvedBy    string         `json:"resolvedBy,omitempty"`
	ResolvedDate  string         `json:"resolvedDate,omitempty"`
	ClosedBy      string         `json:"closedBy,omitempty"`
	ClosedDate    string         `json:"closedDate,omitempty"`
	Actions       []ActionRecord `json:"actions,omitempty"`
}

type Todo struct {
	ID           int    `json:"id"`
	Account      string `json:"account,omitempty"`
	Date         string `json:"date,omitempty"`
	Begin        string `json:"begin,omitempty"`
	End          string `json:"end,omitempty"`
	Type         string `json:"type,omitempty"`
	Pri          int    `json:"pri"`
	Name         string `json:"name"`
	Desc         string `json:"desc,omitempty"`
	Status       string `json:"status"`
	Private      bool   `json:"private,omitempty"`
	AssignedTo   string `json:"assignedTo,omitempty"`
	AssignedName string `json:"assignedName,omitempty"`
	IDValue      int    `json:"idvalue,omitempty"`
}

type EffortRecord struct {
	ID       int     `json:"id"`
	Date     string  `json:"date"`
	Consumed float64 `json:"consumed"`
	Left     float64 `json:"left"`
	Work     string  `json:"work,omitempty"`
	Account  string  `json:"account,omitempty"`
}

type ActionRecord struct {
	ID      int    `json:"id"`
	Actor   string `json:"actor"`
	Action  string `json:"action"`
	Date    string `json:"date"`
	Comment string `json:"comment,omitempty"`
}

type PagedResult[T any] struct {
	Items []T `json:"items"`
	Total int `json:"total"`
	Page  int `json:"page"`
	Limit int `json:"limit"`
}

type MyDashboardData struct {
	Profile          *UserProfile   `json:"profile,omitempty"`
	TodoWaitCount    int            `json:"todoWaitCount"`
	TodoDoingCount   int            `json:"todoDoingCount"`
	TaskCount        int            `json:"taskCount"`
	BugCount         int            `json:"bugCount"`
	StoryCount       int            `json:"storyCount"`
	Todos            []Todo         `json:"todos"`
	AssignedTasks    []Task         `json:"assignedTasks"`
	AssignedBugs     []Bug          `json:"assignedBugs"`
	AssignedStories  []Story        `json:"assignedStories"`
	PageAPIAvailable bool           `json:"pageApiAvailable"`
	PageAPIError     string         `json:"pageApiError,omitempty"`
}

type ChannelStatus struct {
	BaseURL          string       `json:"baseUrl"`
	RestAPIAvailable bool         `json:"restApiAvailable"`
	RestAPIError     string       `json:"restApiError,omitempty"`
	PageAPIAvailable bool         `json:"pageApiAvailable"`
	PageAPIError     string       `json:"pageApiError,omitempty"`
	Profile          *UserProfile `json:"profile,omitempty"`
}

type DynamicItem struct {
	ID           int    `json:"id"`
	ObjectType   string `json:"objectType"`
	ObjectID     int    `json:"objectID"`
	Product      string `json:"product,omitempty"`
	Project      int    `json:"project,omitempty"`
	Execution    int    `json:"execution,omitempty"`
	Actor        string `json:"actor"`
	ActorName    string `json:"actorName"`
	Action       string `json:"action"`
	ActionLabel  string `json:"actionLabel,omitempty"`
	ObjectLabel  string `json:"objectLabel,omitempty"`
	ObjectName   string `json:"objectName,omitempty"`
	ObjectLink   string `json:"objectLink,omitempty"`
	Date         string `json:"date,omitempty"`
	OriginalDate string `json:"originalDate,omitempty"`
	Time         string `json:"time,omitempty"`
	Comment      string `json:"comment,omitempty"`
	Extra        string `json:"extra,omitempty"`
	Major        bool   `json:"major"`
}

type DynamicDateGroup struct {
	Date  string        `json:"date"`
	Items []DynamicItem `json:"items"`
}

type MyDynamicsResult struct {
	Type     string             `json:"type"`
	RecTotal int                `json:"recTotal"`
	Total    int                `json:"total"`
	Groups   []DynamicDateGroup `json:"groups"`
}

type MessageItem struct {
	ID            int    `json:"id"`
	Subject       string `json:"subject,omitempty"`
	Content       string `json:"content"`
	PrefixText    string `json:"prefixText,omitempty"`
	LinkText      string `json:"linkText,omitempty"`
	ObjectType    string `json:"objectType,omitempty"`
	ObjectID      int    `json:"objectID,omitempty"`
	ActionID      int    `json:"actionID,omitempty"`
	CreatedBy     string `json:"createdBy,omitempty"`
	CreatedByName string `json:"createdByName,omitempty"`
	CreatedDate   string `json:"createdDate,omitempty"`
	ShowTime      string `json:"showTime,omitempty"`
	Status        string `json:"status,omitempty"`
	Read          bool   `json:"read"`
}

type MessageDateGroup struct {
	Date  string        `json:"date"`
	Items []MessageItem `json:"items"`
}

type MessageListResult struct {
	Active      string             `json:"active"`
	UnreadCount int                `json:"unreadCount"`
	AllCount    int                `json:"allCount"`
	Total       int                `json:"total"`
	Groups      []MessageDateGroup `json:"groups"`
}

type MessageUnreadCount struct {
	UnreadCount int `json:"unreadCount"`
	ShowCount   int `json:"showCount"`
}

type WorkReportEntry struct {
	ObjectType  string  `json:"objectType"`
	ObjectID    int     `json:"objectID"`
	ObjectLabel string  `json:"objectLabel,omitempty"`
	Title       string  `json:"title"`
	ActionLabel string  `json:"actionLabel,omitempty"`
	Date        string  `json:"date,omitempty"`
	Time        string  `json:"time,omitempty"`
	Consumed    float64 `json:"consumed,omitempty"`
	Comment     string  `json:"comment,omitempty"`
	URL         string  `json:"url,omitempty"`
}

type WorkReportDailyGroup struct {
	Date  string            `json:"date"`
	Items []WorkReportEntry `json:"items"`
}

type WorkReportStats struct {
	CompletedTasks     int     `json:"completedTasks"`
	ResolvedBugs       int     `json:"resolvedBugs"`
	ActiveTasks        int     `json:"activeTasks"`
	Stories            int     `json:"stories"`
	Others             int     `json:"others"`
	TotalConsumedHours float64 `json:"totalConsumedHours"`
}

type WorkReportResult struct {
	Period         string                 `json:"period"`
	PeriodTitle    string                 `json:"periodTitle"`
	GeneratedDate  string                 `json:"generatedDate"`
	Author         string                 `json:"author,omitempty"`
	RawCount       int                    `json:"rawCount"`
	RecTotal       int                    `json:"recTotal"`
	Stats          WorkReportStats        `json:"stats"`
	CompletedTasks []WorkReportEntry      `json:"completedTasks"`
	ResolvedBugs   []WorkReportEntry      `json:"resolvedBugs"`
	ActiveTasks    []WorkReportEntry      `json:"activeTasks"`
	Stories        []WorkReportEntry      `json:"stories"`
	Others         []WorkReportEntry      `json:"others"`
	InProgressPlan []WorkReportEntry      `json:"inProgressPlan"`
	DailyGroups    []WorkReportDailyGroup `json:"dailyGroups"`
	RenderedText   string                 `json:"renderedText"`
}
