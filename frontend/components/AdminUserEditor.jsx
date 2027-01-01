"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import AvatarUploader from "@/components/AvatarUploader";
import { DataSkeleton, Modal, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const emptyForm = { full_name: "", class_name: "", institute: "", bio: "", username: "", avatar: null };

export default function AdminUserEditor({ person, onClose, onSaved }) {
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const personId = person?.id;

  useEffect(() => {
    if (!personId) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    api(`admin/users/${personId}/profile`).then((data) => {
      if (!active) return;
      const profile = data.profile || {};
      setForm({
        full_name: profile.full_name || "",
        class_name: profile.class_name || "",
        institute: profile.institute || "",
        bio: profile.bio || "",
        username: profile.username || "",
        avatar: profile.avatar || null,
      });
    }).catch((requestError) => {
      if (active) setError(errorMessage(requestError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [personId, reloadKey]);

  const update = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        ...form,
        full_name: form.full_name.trim(),
        class_name: form.class_name.trim(),
        institute: form.institute.trim(),
        bio: form.bio.trim(),
        username: form.username.trim() || null,
        avatar: form.avatar || null,
      };
      const data = await api(`admin/users/${personId}/profile`, payload, "PUT");
      onSaved?.(data.user);
      onClose();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={!!person} onClose={onClose} title={`Edit user${person?.email ? ` · ${person.email}` : ""}`} className="admin-editor-modal">
      {loading ? <DataSkeleton variant="list" count={2} label="Loading user profile" /> : <form className="form-grid" onSubmit={save}>
        <div className="field full"><label htmlFor="admin-user-name">Full name</label><input id="admin-user-name" value={form.full_name} onChange={(event) => update("full_name", event.target.value)} required /></div>
        <div className="field"><label htmlFor="admin-user-class">Class / year</label><input id="admin-user-class" value={form.class_name} onChange={(event) => update("class_name", event.target.value)} required /></div>
        <div className="field"><label htmlFor="admin-user-institute">Institute</label><input id="admin-user-institute" value={form.institute} onChange={(event) => update("institute", event.target.value)} required /></div>
        <div className="field full"><label htmlFor="admin-user-username">Username <span className="optional">optional</span></label><input id="admin-user-username" value={form.username} onChange={(event) => update("username", event.target.value)} /><span className="field-hint">3–30 letters, numbers, or underscores. Must be unique.</span></div>
        <div className="field full"><label htmlFor="admin-user-bio">Bio <span className="optional">optional</span></label><textarea id="admin-user-bio" value={form.bio} onChange={(event) => update("bio", event.target.value)} /></div>
        <div className="field full"><span className="field-label">Profile picture <span className="optional">optional</span></span><AvatarUploader value={form.avatar} onChange={(value) => update("avatar", value)} /></div>
        <div className="full"><StatusMessage>{error}</StatusMessage>{error && !form.full_name ? <button className="button button-outline button-small" type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button> : null}<p className="field-hint">Email, verification status, and role are not editable here. Role changes require super admin.</p><div className="modal-actions"><button className="button button-ghost" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save profile"}<Save size={14} /></button></div></div>
      </form>}
    </Modal>
  );
}
