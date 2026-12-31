"use client";

import { useParams } from "next/navigation";
import ExamRunner from "@/components/ExamRunner";

export default function ExamPage() {
  const params = useParams();
  return <ExamRunner id={params.id} />;
}
