import { getRuralAccess } from "@/lib/rural/access";
import { riDb } from "@/lib/rural/db";
import { CHAPTER_ROLES, RURAL_APP, roleLabel } from "@/lib/rural/constants";
import { NoAccess, Shell } from "../_ui/Shell";
import { EndRoleButton, GrantForm } from "../_ui/TeamForms";

export default async function Page() {
  const a = await getRuralAccess();
  if (!a.ok) return <NoAccess title={a.signedIn ? undefined : "Sign in to continue"} reason={a.reason} signIn={!a.signedIn} />;
  const v = a.viewer;
  if (!v.national) return <NoAccess reason="This page is for the national RI team only." />;
  const dir = riDb().schema("yi_directory");
  const { data: rows } = await dir.from("role_assignments").select("id, person_id, role, yi_chapter").eq("app", RURAL_APP).eq("is_active", true);
  const ids = [...new Set((rows ?? []).map((r) => r.person_id))];
  const { data: people } = ids.length ? await dir.from("people").select("id, full_name, email").in("id", ids) : { data: [] };
  const who = Object.fromEntries((people ?? []).map((p) => [p.id, p]));
  const list = (rows ?? []).sort((x, y) => (x.yi_chapter ?? "").localeCompare(y.yi_chapter ?? ""));
  return (
    <Shell v={v}>
      <h1 className="text-xl font-black text-[#000066]">RI team</h1>
      <p className="mb-4 text-sm text-black/55">National RI team only. People sign in with their normal Yi Connect login; here you give them an RI role. Chapter Chairs and Co-Chairs already see their own chapter.</p>
      <section className="card mb-4 p-4">
        <h2 className="mb-3 font-bold text-[#000066]">Add someone</h2>
        <GrantForm chapters={v.chapters.map(({ id, name }) => ({ id, name }))} roles={CHAPTER_ROLES} />
      </section>
      <section className="card mb-4 p-4">
        <h2 className="mb-2 font-bold text-[#000066]">People with an RI role ({list.length})</h2>
        <ul className="divide-y divide-black/5">
          {list.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-2 py-3" data-role-email={who[r.person_id]?.email ?? ""}>
              <div>
                <div className="font-semibold">{who[r.person_id]?.full_name ?? "Unknown person"}</div>
                <div className="text-xs text-black/55">{roleLabel(r.role)}{r.yi_chapter ? ` · ${r.yi_chapter}` : ""} · {who[r.person_id]?.email}</div>
              </div>
              <EndRoleButton id={r.id} name={who[r.person_id]?.full_name ?? ""} />
            </li>
          ))}
          {list.length === 0 && <li className="py-3 text-sm text-black/50">No one yet.</li>}
        </ul>
      </section>
    </Shell>
  );
}
