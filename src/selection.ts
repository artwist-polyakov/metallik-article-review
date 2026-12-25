type Original = {path:string; originalSha256:string; decision:string|null};

// Побайтовые копии и проверенные вручную варианты одного снимка разного размера.
export function resolveSelection<T extends Original>(files:T[], duplicates:string[][]) {
  const hashes=new Map(files.map(file=>[file.path,file.originalSha256]));
  const groups=new Map<string,string>();
  for(const paths of duplicates) {
    const primary=hashes.get(paths[0]);
    if(!primary || paths.length<2) throw Error("Неверная группа повторов");
    for(const path of paths) {
      const hash=hashes.get(path);
      if(!hash || (groups.has(hash) && groups.get(hash)!==primary)) throw Error("Противоречие в списке повторов");
      groups.set(hash,primary);
    }
  }
  const photoId=(file:T)=>groups.get(file.originalSha256)??file.originalSha256;
  const replace=new Set(files.filter(file=>file.decision==="fix").map(photoId));
  return files.map(file=>{
    if(file.decision!=="keep" && file.decision!=="fix") throw Error("Первый отбор не завершён");
    const decision:"fix"|"keep"=replace.has(photoId(file))?"fix":"keep";
    return {...file,initialDecision:file.decision,decision,photoId:photoId(file)};
  });
}
