"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, ArrowLeft, FolderOpen, LogOut, Pencil, RefreshCw, Save, Settings2, ShieldCheck, Trash2, Users } from "lucide-react";
import AppShell, { WorkspaceError } from "@/components/AppShell";
import AdminUserEditor from "@/components/AdminUserEditor";
import { LoadingBlock, Modal, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const roleLabels = { student: "Student", teacher: "Teacher", admin: "Admin", super_admin: "Super admin" };
const staffRoles = new Set(["admin", "super_admin"]);

function formatDate(value) {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function AdminPagination({ resource, pagination, page, onPage }) {
  if (!pagination || pagination.pages <= 1) return null;
  return <div className="pagination admin-pagination" aria-label={`${resource} pagination`}><button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><span>Page {page} of {pagination.pages} · {pagination.total} records</span><button type="button" disabled={page >= pagination.pages} onClick={() => onPage(page + 1)}>Next</button></div>;
}

export default function AdminDashboard() {
  const [user, setUser] = useState(null);
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [collections, setCollections] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [audit, setAudit] = useState([]);
  const [settings, setSettings] = useState({ registration_enabled: true, maintenance_mode: false, leaderboard_enabled: true, public_profiles_enabled: false, support_email: "", site_name: "EKJAM" });
  const [tab, setTab] = useState("users");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState("success");
  const [savingId, setSavingId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editJson, setEditJson] = useState("");
  const [editorError, setEditorError] = useState("");
  const [savingEditor, setSavingEditor] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [pages, setPages] = useState({ users: 1, collections: 1, attempts: 1, audit: 1 });
  const [pagination, setPagination] = useState({});

  const notify = (text, nextTone = "success") => { setMessage(text); setTone(nextTone); };

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const currentUser = await api("me");
      setUser(currentUser);
      if (!staffRoles.has(currentUser.role)) {
        setError("Admin access required.");
        return;
      }
      const [overviewData, usersData, collectionsData, attemptsData, auditData, settingsData] = await Promise.all([
        api("admin/overview"),
        api(`admin/users?page=${pages.users}&page_size=50`),
        api(`admin/collections?page=${pages.collections}&page_size=50`),
        api(`admin/attempts?page=${pages.attempts}&page_size=50`),
        api(`admin/audit?page=${pages.audit}&page_size=50`),
        api("admin/settings"),
      ]);
      setOverview(overviewData);
      setUsers(usersData.users);
      setCollections(collectionsData.collections);
      setAttempts(attemptsData.attempts);
      setAudit(auditData.audit);
      setPagination({ users: usersData.pagination, collections: collectionsData.pagination, attempts: attemptsData.pagination, audit: auditData.pagination });
      setSettings(settingsData);
      setSettingsError("");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [pages]);

  const changePage = (resource, page) => setPages((previous) => ({ ...previous, [resource]: page }));

  const isSuper = user?.role === "super_admin";
  const isStaff = user && staffRoles.has(user.role);

  const changeRole = async (userId, role) => {
    setSavingId(userId);
    setMessage("");
    try {
      const updated = await api(`admin/users/${userId}/role`, { role }, "PATCH");
      setUsers((previous) => previous.map((person) => person.id === userId ? updated : person));
      notify(`${updated.email} is now ${roleLabels[updated.role]}.`);
      await load();
      if (userId === user?.id) window.location.reload();
    } catch (requestError) {
      notify(errorMessage(requestError), "error");
    } finally {
      setSavingId(null);
    }
  };

  const openEditor = async (collection) => {
    setMessage("");
    setEditingUser(null);
    try {
      const detail = await api(`admin/collections/${collection.id}`);
      setEditing(detail);
      setEditTitle(detail.title);
      setEditJson(JSON.stringify({ schema_version: "1.0", title: detail.title, questions: detail.questions }, null, 2));
      setEditorError("");
    } catch (requestError) {
      notify(errorMessage(requestError), "error");
    }
  };

  const saveEditor = async (event) => {
    event.preventDefault();
    setSavingEditor(true);
    setEditorError("");
    try {
      const payload = JSON.parse(editJson);
      payload.schema_version = "1.0";
      payload.title = editTitle.trim();
      await api(`admin/collections/${editing.id}`, payload, "PUT");
      setEditing(null);
      notify("Collection updated. Existing attempt snapshots were preserved.");
      await load();
    } catch (requestError) {
      setEditorError(requestError instanceof SyntaxError ? "Invalid JSON. Check the question collection and try again." : errorMessage(requestError));
    } finally {
      setSavingEditor(false);
    }
  };

  const deleteCollection = async (collection) => {
    if (!window.confirm(`Delete “${collection.title}”? Existing attempt snapshots will be preserved.`)) return;
    setSavingId(collection.id);
    setMessage("");
    try {
      await api(`admin/collections/${collection.id}`, undefined, "DELETE");
      notify("Collection deleted. Existing attempt snapshots were preserved.");
      await load();
    } catch (requestError) {
      notify(errorMessage(requestError), "error");
    } finally {
      setSavingId(null);
    }
  };

  const deleteAttempt = async (attempt) => {
    if (!window.confirm(`Delete attempt #${attempt.id} for ${attempt.owner_email}?`)) return;
    setSavingId(`attempt-${attempt.id}`);
    setMessage("");
    try {
      await api(`admin/attempts/${attempt.id}`, undefined, "DELETE");
      notify(`Attempt #${attempt.id} deleted.`);
      await load();
    } catch (requestError) {
      notify(errorMessage(requestError), "error");
    } finally {
      setSavingId(null);
    }
  };

  const revokeSession = async (person) => {
    if (!window.confirm(`Sign out ${person.email} from all current sessions?`)) return;
    setSavingId(person.id);
    setMessage("");
    try {
      await api(`admin/users/${person.id}/session`, {}, "POST");
      notify(`${person.email} has been signed out.`);
      await load();
    } catch (requestError) {
      notify(errorMessage(requestError), "error");
    } finally {
      setSavingId(null);
    }
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    setSettingsSaving(true);
    setSettingsError("");
    try {
      const updated = await api("admin/settings", {
        ...settings,
        support_email: settings.support_email?.trim() || null,
        site_name: settings.site_name?.trim() || "EKJAM",
      }, "PUT");
      setSettings(updated);
      notify("Platform settings saved.");
      await load();
    } catch (requestError) {
      setSettingsError(errorMessage(requestError));
    } finally {
      setSettingsSaving(false);
    }
  };

  const tabs = [
    { id: "users", label: "Users", icon: Users },
    { id: "content", label: "Collections", icon: FolderOpen },
    { id: "attempts", label: "Attempts", icon: Activity },
    { id: "settings", label: "Settings", icon: Settings2 },
    { id: "audit", label: "Audit log", icon: ShieldCheck },
  ];
  const counts = overview?.counts || {};
  const paginationResource = tab === "content" ? "collections" : tab;

  return (
    <AppShell title="Admin">
      {loading ? <LoadingBlock label="Opening the admin control centre" /> : !isStaff ? (
        <section className="panel admin-access"><ShieldCheck size={30} /><div className="eyebrow"><span />RESTRICTED AREA</div><h2>Admin access required.</h2><p>{error || "Your account does not have staff permissions."}</p><Link className="button button-outline" href="/dashboard"><ArrowLeft size={15} /> Return to student workspace</Link></section>
      ) : error ? <WorkspaceError error={error} onRetry={load} /> : <>
        <div className="page-heading"><div><div className="eyebrow"><span />ADMIN CONTROL CENTRE</div><h2>Operate EKJAM.</h2><p>Manage platform content, users, attempts, and settings with an accountable audit trail.</p></div><div className="admin-heading-actions"><span className={`badge ${isSuper ? "gold" : "emerald"}`}>{roleLabels[user.role]}</span><button className="button button-outline button-small" type="button" onClick={load}><RefreshCw size={14} /> Refresh</button></div></div>
        <StatusMessage tone={tone}>{message}</StatusMessage>
        <div className="metric-grid admin-metrics">
          <div className="metric-card"><div className="metric-label">USERS</div><div className="metric-value">{counts.users ?? 0}</div><div className="metric-note">{counts.verified_users ?? 0} verified accounts</div></div>
          <div className="metric-card"><div className="metric-label">COLLECTIONS</div><div className="metric-value">{counts.collections ?? 0}</div><div className="metric-note">Across all owners</div></div>
          <div className="metric-card"><div className="metric-label">ATTEMPTS</div><div className="metric-value">{counts.attempts ?? 0}</div><div className="metric-note">{counts.completed_attempts ?? 0} completed</div></div>
          <div className="metric-card"><div className="metric-label">STAFF</div><div className="metric-value">{(overview?.roles?.admin || 0) + (overview?.roles?.super_admin || 0)}</div><div className="metric-note">Admin and super admin</div></div>
        </div>
        <div className="admin-tabs" role="tablist" aria-label="Admin sections">{tabs.map((item) => { const Icon = item.icon; return <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}><Icon size={15} />{item.label}</button>; })}</div>

        {tab === "users" && <section className="panel admin-panel"><div className="panel-head"><h3>User directory</h3><span>{users.length} ACCOUNTS</span></div><div className="panel-body admin-table-wrap"><table className="admin-table admin-users-table"><thead><tr><th>User</th><th>Status</th><th>Role</th><th>Actions</th></tr></thead><tbody>{users.map((person) => <tr key={person.id}><td><div className="admin-user-cell"><strong>{person.full_name || person.email}</strong><span>{person.email}</span></div></td><td><span className={`badge ${person.verified ? "emerald" : ""}`}>{person.verified ? "Verified" : "Pending"}</span></td><td>{isSuper ? <select className="admin-role-select" aria-label={`Role for ${person.email}`} value={person.role} disabled={savingId === person.id} onChange={(event) => changeRole(person.id, event.target.value)}><option value="student">Student</option><option value="teacher">Teacher</option><option value="admin">Admin</option><option value="super_admin">Super admin</option></select> : <span className="badge">{roleLabels[person.role] || person.role}</span>}</td><td><div className="admin-row-actions"><button className="button button-outline button-small" type="button" onClick={() => { setEditing(null); setEditingUser(person); }}><Pencil size={13} /> Edit profile</button><button className="button button-outline button-small" type="button" disabled={person.id === user.id || savingId === person.id} title={person.id === user.id ? "Use Sign out for your own session" : "Revoke this user's sessions"} onClick={() => revokeSession(person)}><LogOut size={13} /> Sign out</button></div></td></tr>)}</tbody></table><div className="modal-note admin-permission-note">Admins can edit profiles and revoke sessions. Only super admin can change roles; verification status cannot be edited by admins.</div></div></section>}

        {tab === "content" && <section className="panel admin-panel"><div className="panel-head"><h3>All collections</h3><span>{collections.length} SAVED</span></div><div className="panel-body admin-table-wrap"><table className="admin-table"><thead><tr><th>Collection</th><th>Owner</th><th>Questions</th><th>Actions</th></tr></thead><tbody>{collections.map((collection) => <tr key={collection.id}><td><strong>{collection.title}</strong></td><td>{collection.owner_email}</td><td>{collection.count}</td><td><div className="admin-row-actions"><button className="button button-outline button-small" type="button" onClick={() => openEditor(collection)}><Pencil size={13} /> Edit</button><button className="button button-danger button-small" type="button" disabled={savingId === collection.id} onClick={() => deleteCollection(collection)}><Trash2 size={13} /> Delete</button></div></td></tr>)}</tbody></table>{!collections.length && <div className="empty-state compact-empty"><FolderOpen size={25} /><h3>No collections yet</h3><p>Collections created by any user will appear here.</p></div>}</div></section>}

        {tab === "attempts" && <section className="panel admin-panel"><div className="panel-head"><h3>Attempt management</h3><span>{attempts.length} RECORDS</span></div><div className="panel-body admin-table-wrap"><table className="admin-table"><thead><tr><th>Attempt</th><th>Student</th><th>Examination</th><th>Status</th><th>Score</th><th>Actions</th></tr></thead><tbody>{attempts.map((attempt) => <tr key={attempt.id}><td>#{attempt.id}</td><td>{attempt.owner_email}</td><td>{attempt.title}</td><td><span className={`badge ${attempt.completed ? "emerald" : ""}`}>{attempt.completed ? "Completed" : "In progress"}</span></td><td>{attempt.score == null ? "—" : `${attempt.score} pts`}</td><td><button className="button button-danger button-small" type="button" disabled={savingId === `attempt-${attempt.id}`} onClick={() => deleteAttempt(attempt)}><Trash2 size={13} /> Delete</button></td></tr>)}</tbody></table>{!attempts.length && <div className="empty-state compact-empty"><Activity size={25} /><h3>No attempts yet</h3><p>Student attempts will appear here with real scores.</p></div>}</div></section>}

        {tab === "settings" && <section className="panel admin-panel"><div className="panel-head"><h3>Platform settings</h3><span>ADMIN CONTROLS</span></div><div className="panel-body"><form className="form-grid" onSubmit={saveSettings}><div className="field full"><label htmlFor="admin-site-name">Site name</label><input id="admin-site-name" value={settings.site_name || "EKJAM"} onChange={(event) => setSettings((previous) => ({ ...previous, site_name: event.target.value }))} /></div><div className="field full"><label htmlFor="admin-support-email">Support email</label><input id="admin-support-email" type="email" value={settings.support_email || ""} onChange={(event) => setSettings((previous) => ({ ...previous, support_email: event.target.value }))} /></div><label className="checkbox"><input type="checkbox" checked={settings.registration_enabled} onChange={(event) => setSettings((previous) => ({ ...previous, registration_enabled: event.target.checked }))} /> Accept new registrations</label><label className="checkbox"><input type="checkbox" checked={settings.leaderboard_enabled} onChange={(event) => setSettings((previous) => ({ ...previous, leaderboard_enabled: event.target.checked }))} /> Enable public leaderboards</label><label className="checkbox"><input type="checkbox" checked={settings.public_profiles_enabled} onChange={(event) => setSettings((previous) => ({ ...previous, public_profiles_enabled: event.target.checked }))} /> Enable opt-in public profiles</label><label className="checkbox"><input type="checkbox" checked={settings.maintenance_mode} onChange={(event) => setSettings((previous) => ({ ...previous, maintenance_mode: event.target.checked }))} /> Maintenance mode</label><p className="field-hint full settings-copy">Maintenance mode blocks application API traffic except health, login, Google callback, and the settings endpoint used to disable it.</p><div className="modal-note full">Role assignment remains super-admin-only. Email verification always requires the emailed link and password.</div><div className="full"><StatusMessage>{settingsError}</StatusMessage><button className="button button-primary" type="submit" disabled={settingsSaving}>{settingsSaving ? "Saving…" : "Save settings"}<Save size={14} /></button></div></form></div></section>}

        {tab === "audit" && <section className="panel admin-panel"><div className="panel-head"><h3>Privileged action audit</h3><span>LATEST 100</span></div><div className="panel-body admin-audit-list">{audit.map((entry) => <div className="admin-audit-row" key={entry.id}><div><strong>{entry.action}</strong><span>{entry.actor_email} · {entry.target_type} #{entry.target_id || "—"}</span></div><div><code>{JSON.stringify(entry.details)}</code><time>{formatDate(entry.created_at)}</time></div></div>)}{!audit.length && <div className="empty-state compact-empty"><ShieldCheck size={25} /><h3>No privileged actions yet</h3><p>Role, content, user, attempt, and settings changes will be recorded here.</p></div>}</div></section>}
        {["users", "content", "attempts", "audit"].includes(tab) && <AdminPagination resource={paginationResource} pagination={pagination[paginationResource]} page={pages[paginationResource]} onPage={(page) => changePage(paginationResource, page)} />}
      </>}

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit collection" className="admin-editor-modal"><form className="form-grid" onSubmit={saveEditor}><div className="field full"><label htmlFor="admin-collection-title">Collection title</label><input id="admin-collection-title" value={editTitle} onChange={(event) => setEditTitle(event.target.value)} required /></div><div className="field full"><label htmlFor="admin-collection-json">Questions JSON</label><textarea id="admin-collection-json" className="admin-json-editor" value={editJson} onChange={(event) => setEditJson(event.target.value)} required /><span className="field-hint">Admin-only editor. Existing attempt snapshots keep their original questions.</span></div><StatusMessage>{editorError}</StatusMessage><div className="modal-actions"><button className="button button-ghost" type="button" onClick={() => setEditing(null)}>Cancel</button><button className="button button-primary" type="submit" disabled={savingEditor}>{savingEditor ? "Saving…" : "Save changes"}<Pencil size={14} /></button></div></form></Modal>
      <AdminUserEditor person={editingUser} onClose={() => setEditingUser(null)} onSaved={(updated) => { notify(`${updated.email}'s profile was updated.`); load(); }} />
    </AppShell>
  );
}
