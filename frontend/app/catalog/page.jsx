"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import AppShell from "@/components/AppShell";
import PublicExams from "@/components/PublicExams";

export default function CatalogPage() {
  return <AppShell title="Explore examinations" allowAnonymous>
    <div className="page-heading"><div><div className="eyebrow"><span />PUBLIC CATALOG</div><h2>Find your next challenge.</h2><p>Browse real published examinations. Sign in to start an attempt and save your progress.</p></div><Link className="button button-primary" href="/login">Sign in to participate <ArrowRight size={15} /></Link></div>
    <PublicExams />
  </AppShell>;
}
