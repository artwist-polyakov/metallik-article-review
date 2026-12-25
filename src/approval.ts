import { resolveSelection } from "./selection";
import type { Catalog, Article } from "./model";
import { report, type Decisions, type References } from "./review";

type Version = {src:string; sha256:string; size:number; photo:string};
type Batch = {accepted?:string[]; revised?:string[]; datasetId:string; ids:string[]; initialFix:string[]; duplicates:string[][]; proposed:Record<string,Version>};
export const approvalOptions = [["ok","ОК","check"],["revise","На доработку","edit"]] as const;

export class Approval {
  readonly articles:Article[];
  readonly originals:ReturnType<typeof resolveSelection<ReturnType<typeof report>["files"][number]>>;
  readonly keys=new Set<string>();
  readonly revised=new Set<string>();
  readonly accepted:Decisions=new Map();
  key(path:string) {return this.batch.proposed[path].photo;}
  constructor(private catalog:Catalog, private batch:Batch) {
    const refs:References = new Map();
    const selected = new Set(batch.initialFix);
    const initial:Decisions = new Map();
    for (const a of catalog.articles) for (const p of a.pairs) {
      if (!refs.has(p.path)) refs.set(p.path,[]);
      refs.get(p.path)!.push({article:a,slot:p.slot});
      initial.set(p.path, {decision:selected.has(p.path)?"fix":"keep",comment:""});
    }
    if (catalog.dataset !== batch.datasetId || batch.initialFix.some(path=>!refs.has(path)) ||
        selected.size !== batch.initialFix.length) throw Error("Неверный список отбора");
    this.originals = resolveSelection(report(catalog.dataset,refs,initial).files,batch.duplicates);
    const photosByPath=new Map(this.originals.filter(f=>f.decision==="fix").map(f=>[f.path,f.photoId]));
    const shown = new Set<string>();
    this.articles = batch.ids.map(id=>{
      const a = catalog.articles.find(article=>article.id===id);
      if (!a) throw Error("Нет статьи " + id);
      const photos = new Map<string,Article["pairs"][number]>();
      for(const p of a.pairs) {
        if (!batch.proposed[p.path]) continue;
        const v = batch.proposed[p.path];
        shown.add(p.path);
        if (!v.photo || v.photo!==photosByPath.get(p.path)) throw Error("Неверное соответствие снимка и файла");
        this.keys.add(v.photo);
        const pair = {...p,before:"../"+p.before, after:v.src, newSize:v.size, afterSha256:v.sha256};
        const first=photos.get(v.photo);
        if (first) (first.copies??=[]).push(pair);
        else photos.set(v.photo,pair);
      }
      const pairs=[...photos.values()];
      if (!pairs.length) throw Error("В статье нет новых изображений");
      return {...a,pairs};
    });
    // Предыдущие оценки относятся только к конкретным версиям всех размеров снимка.
    const accepted=new Set(batch.accepted??[]);
    const revised=new Set(batch.revised??[]);
    const versions=Object.values(batch.proposed);
    for (const photo of this.keys) {
      const copies=versions.filter(v=>v.photo===photo);
      if (copies.every(v=>accepted.has(v.sha256))) this.accepted.set(photo,{decision:"ok",comment:""});
      else if (copies.every(v=>revised.has(v.sha256))) this.revised.add(photo);
    }
    if (this.originals.some(row=>this.keys.has(row.photoId) && !shown.has(row.path)))
      throw Error("Подготовлены не все копии одного снимка");
    if (shown.size!==Object.keys(batch.proposed).length) throw Error("Не все файлы сопоставлены");
  }
  totals(notes:Decisions, byFile=false) {
    const keys=byFile?Object.values(this.batch.proposed).map(v=>v.photo):[...this.keys];
    const count={ok:0,revise:0,pending:0,total:keys.length};
    for(const key of keys){
      const vote=notes.get(key);
      if (vote?.decision==="ok") count.ok++;
      else if (vote?.decision==="revise" && vote.comment.trim()) count.revise++;
      else count.pending++;
    }
    return count;
  }
  export(notes:Decisions) {
    const {ok,revise,pending,total:available} = this.totals(notes,true);
    const total=this.originals.length,fix=this.originals.filter(row=>row.decision==="fix").length;
    const files=this.originals.map(row=>{
      const v=this.batch.proposed[row.path];
      const vote=v?notes.get(v.photo):undefined;
      const comment=vote?.comment ?? "";
      const status:"ok"|"revise"|null=comment.trim() ? "revise" : vote?.decision==="ok" ? "ok" : null;
      return {...row, review:v?{versionSha256:v.sha256, status, comment:status==="revise"?comment:""}:null};
    });
    return {schemaVersion:2, purpose:"review-candidates", datasetId:this.catalog.dataset,
      exportedAt:new Date().toISOString(),
      summary:{total,keep:total-fix,fix,waiting:fix-available,available,ok,revise,pending,photos:this.totals(notes)},files};
  }
  import(json:string):Decisions {
    let data:ReturnType<Approval['export']>;
    try {data=JSON.parse(json);} catch {throw Error("Не удалось прочитать JSON.");}
    if (data?.schemaVersion!==2 || data.purpose!=="review-candidates" || data.datasetId!==this.catalog.dataset)
      throw Error("Выберите JSON согласования новых изображений.");
    if (!Array.isArray(data.files) || data.files.length!==this.originals.length)
      throw Error("Неполный список файлов.");
    const rows=new Map(data.files.map(row=>[row?.path,row] as const));
    const result:Decisions=new Map();
    const seen=new Set<string>();
    for (const original of this.originals) {
      const row=rows.get(original.path);
      if (!row || row.originalSha256!==original.originalSha256 || row.candidateSha256!==original.candidateSha256 ||
        row.initialDecision!==original.initialDecision || row.photoId!==original.photoId ||
        row.decision!==original.decision || row.comment!==original.comment ||
        JSON.stringify(row.uses)!==JSON.stringify(original.uses)) throw Error("Список отличается от исходного отбора.");
      const v=this.batch.proposed[original.path], item=row.review;
      if (!v && item===null) continue;
      if (!v || !item || item.versionSha256!==v.sha256)
        throw Error("Набор новых изображений изменился. Проверьте версию отчёта.");
      if (typeof item.comment!=="string" || item.comment.length>2000 ||
        ![null,"ok","revise"].includes(item.status) || (item.status==="revise" ? !item.comment.trim() : item.comment!==""))
        throw Error("Ошибка решения или отсутствует комментарий к доработке.");
      const existing=result.get(v.photo);
      if (seen.has(v.photo) && (item.status!==(existing?.decision??null) || item.comment!==(existing?.comment??"")))
        throw Error("У копий одной фотографии разные решения.");
      seen.add(v.photo);
      if (item.status==="ok" || item.status==="revise") result.set(v.photo,{decision:item.status,comment:item.comment});
    }
    return result;
  }
}
