"use client";

import Link from "next/link";
import { BrandMark } from "@/components/Brand";

export default function Error({ error, reset }) {
  return <main className="initial-loader" role="alert"><BrandMark size={54} /><div className="loader-wordmark">EXAMIFY</div><h1>Something interrupted the page.</h1><p>{error?.message || "The page could not be rendered. Please try again."}</p><div className="modal-actions"><Link className="button button-ghost" href="/">Return home</Link><button className="button button-primary" type="button" onClick={reset}>Try again</button></div></main>;
}
