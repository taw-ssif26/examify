"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save } from "lucide-react";
import AppShell, { WorkspaceError } from "@/components/AppShell";
import AvatarUploader from "@/components/AvatarUploader";
import { DataSkeleton, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const emptyForm = { full_name: "", class_name: "", institute: "", bio: "", username: "", avatar: null, public_visible: false, show_institute: true, show_class: true, show_bio: true };

export default function ProfileEditor() {
  const router = useRouter();
  const [form, setForm] = useState(emptyForm);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api("me");
      setEmail(data.email);
      const profile = data.profile;
      setForm(profile ? {
        full_name: profile.full_name || "",
        class_name: profile.class_name || "",
        institute: profile.institute || "",
        bio: profile.bio || "",
        username: profile.username || "",
        avatar: profile.avatar || null,
        public_visible: profile.public_visible ?? false,
        show_institute: profile.show_institute ?? true,
        show_class: profile.show_class ?? true,
        show_bio: profile.show_bio ?? true,
      } : emptyForm);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);
  const update = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));

  const save = async (event) => {
    event.preventDefault();
    setError("");
    if (!form.full_name.trim() || !form.class_name.trim() || !form.institute.trim()) {
      setError("Full name, class, and institute are required.");
      return;
    }
    setSaving(true);
    try {
      await api("profile", {
        ...form,
        full_name: form.full_name.trim(),
        class_name: form.class_name.trim(),
        institute: form.institute.trim(),
        bio: form.bio.trim(),
        username: form.username.trim() || null,
        avatar: form.avatar || null,
      }, "PUT");
      router.push("/profile");
      router.refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
      setSaving(false);
    }
  };

  return (
    <AppShell title="Edit profile">
      {loading ? <DataSkeleton variant="list" count={3} label="Loading your academic profile" /> : error && !email ? <WorkspaceError error={error} onRetry={load} /> : <>
        <div className="page-heading"><div><div className="eyebrow"><span />ACADEMIC IDENTITY</div><h2>Make your profile yours.</h2><p>Keep your academic details and profile picture up to date.</p></div><Link className="button button-ghost" href="/profile"><ArrowLeft size={15} /> Back to profile</Link></div>
        <section className="panel profile-edit-panel"><div className="panel-head"><h3>Profile details</h3><span>{email}</span></div><div className="panel-body"><form className="form-grid" onSubmit={save}>
          <div className="field full"><label htmlFor="edit-full-name">Full name</label><input id="edit-full-name" autoComplete="name" maxLength={120} value={form.full_name} onChange={(event) => update("full_name", event.target.value)} required /></div>
          <div className="field"><label htmlFor="edit-class">Class / year</label><input id="edit-class" maxLength={120} value={form.class_name} onChange={(event) => update("class_name", event.target.value)} required /></div>
          <div className="field"><label htmlFor="edit-institute">Institute</label><input id="edit-institute" autoComplete="organization" maxLength={200} value={form.institute} onChange={(event) => update("institute", event.target.value)} required /></div>
          <div className="field full"><label htmlFor="edit-username">Username <span className="optional">optional</span></label><input id="edit-username" autoComplete="username" maxLength={30} value={form.username} onChange={(event) => update("username", event.target.value)} /><span className="field-hint">3–30 letters, numbers, or underscores. Must be unique.</span></div>
          <div className="field full"><label htmlFor="edit-bio">Bio <span className="optional">optional</span></label><textarea id="edit-bio" maxLength={1000} value={form.bio} onChange={(event) => update("bio", event.target.value)} placeholder="Tell others about your academic goals" /></div>
          <div className="field full"><span className="field-label">Profile picture <span className="optional">optional</span></span><AvatarUploader value={form.avatar} onChange={(value) => update("avatar", value)} /></div>
          <div className="field full privacy-controls"><span className="field-label">Public profile privacy</span><label className="checkbox"><input type="checkbox" checked={form.public_visible} onChange={(event) => update("public_visible", event.target.checked)} /> Allow my public profile when the platform enables public profiles</label><label className="checkbox"><input type="checkbox" checked={form.show_bio} onChange={(event) => update("show_bio", event.target.checked)} /> Show my bio publicly</label><label className="checkbox"><input type="checkbox" checked={form.show_institute} onChange={(event) => update("show_institute", event.target.checked)} /> Show my institute publicly</label><label className="checkbox"><input type="checkbox" checked={form.show_class} onChange={(event) => update("show_class", event.target.checked)} /> Show my class/year publicly</label><p className="field-hint">Your email, password, answers, and private attempt details are never included in a public profile.</p></div>
          <div className="full"><StatusMessage>{error}</StatusMessage><div className="modal-actions"><Link className="button button-ghost" href="/profile">Cancel</Link><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}<Save size={15} /></button></div></div>
        </form></div></section>
      </>}
    </AppShell>
  );
}
