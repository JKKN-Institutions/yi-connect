import { getRuralAccess } from "@/lib/rural/access";
import { rupees } from "@/lib/rural/constants";
import { indiaToday } from "@/lib/rural/db";
import { addIncome } from "@/app/rural/actions/entrepreneurs";
import { NoAccess, Shell } from "../../../_ui/Shell";
import { loadFor } from "../../../_ui/EntrepreneurView";
import { IncomeForm } from "../../../_ui/IncomeForm";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const a = await getRuralAccess();
  if (!a.ok) return <NoAccess title={a.signedIn ? undefined : "Sign in to continue"} reason={a.reason} signIn={!a.signedIn} />;
  const v = a.viewer;
  const r = await loadFor(v, (await params).id);
  if ("deny" in r) return r.deny;
  const { e } = r;
  return (
    <Shell v={v} back={{ href: `/rural/e/${e.id}`, label: e.full_name }}>
      <h1 className="text-xl font-black text-[#000066]">Monthly income: {e.full_name}</h1>
      <p className="mb-4 text-sm text-black/55">{e.ri_code} · at sign-up: {rupees(e.start_monthly_income)}/month</p>
      <IncomeForm action={addIncome.bind(null, e.id)} thisMonth={indiaToday().slice(0, 7)} />
    </Shell>
  );
}
