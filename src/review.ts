import type { Choice, Decision, Reference } from "./model";
export const options = [
  ["keep", "Оставляем", "check"],
  ["fix", "Исправляем", "edit"]
] as const;
export type Decisions = Map<string,Decision>;
export type References = Map<string,Reference[]>;

export function totals(uses: References, notes: Decisions) {
  const counts = { total: uses.size, keep:0, fix:0, pending:0 };
  for (const path of uses.keys()) {
    const vote = notes.get(path)?.decision;
    if (vote === "keep" || vote === "fix") counts[vote]++;
    else counts.pending++;
  }
  return counts;
}

export function report(datasetId:string, uses: References, notes: Decisions) {
  const files = Array.from(uses, ([path,refs]) => {
    const pair = refs[0].article.pairs.find(p => p.path === path)!;
    return {
      path,
      originalSha256:pair.sourceBeforeSha256 ?? pair.beforeSha256,
      candidateSha256:pair.afterSha256,
      uses:refs.map(({article,slot}) => ({articleId:article.id, url:article.url, slot})),
      decision:notes.get(path)?.decision ?? null, comment:notes.get(path)?.comment ?? ""
    };
  });
  return { schemaVersion:1, purpose:"review-originals", datasetId, exportedAt:new Date().toISOString(), summary:totals(uses,notes), files };
}

function validChoice(value: unknown): value is Choice | null {
  return value === null || options.some(([key]) => value === key);
}
export function parseReport(json:string, datasetId:string, uses: References): Decisions {
  let data;
  try { data = JSON.parse(json); }
  catch { throw Error("Не удалось прочитать JSON."); }
  if (data?.schemaVersion !== 1 || data.purpose !== "review-originals" || data.datasetId !== datasetId)
    throw Error("Этот файл относится к другой версии сравнения.");
  if (!Array.isArray(data.files) || data.files.length !== uses.size)
    throw Error("В файле неполный список изображений.");
  const unique = new Set<string>();
  const result: Decisions = new Map();
  for (const file of data.files) {
    const ref = uses.get(file?.path)?.[0];
    const pair = ref?.article.pairs.find(p => p.path === file.path);
    if (!pair || unique.has(file.path) ||
        file.originalSha256 !== (pair.sourceBeforeSha256 ?? pair.beforeSha256) ||
        file.candidateSha256 !== pair.afterSha256 ||
        !validChoice(file.decision) || typeof file.comment !== "string" || file.comment.length > 2000)
      throw Error("Проверьте список файлов, их версии и решения. Импорт отменён.");
    unique.add(file.path);
    if (file.decision || file.comment)
      result.set(file.path,{decision:file.decision,comment:file.comment});
  }
  return result;
}
