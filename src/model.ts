export type Pair = {
  slot: number; path: string; w: number; h: number;
  copies?: Pair[];
  before: string; after: string; oldSize: number; newSize: number;
  beforeSha256: string; afterSha256: string; sourceBeforeSha256?: string;
};
export type Article = { id: string; title: string; url: string; pairs: Pair[] };
export type Catalog = { dataset: string; articles: Article[] };
export type Choice = "keep" | "fix" | "ok" | "revise";
export type Decision = { decision: Choice | null; comment: string };
export type Reference = { article: Article; slot: number };
