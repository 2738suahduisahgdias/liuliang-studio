export function productionRoute(genre:string) {
  if(genre==='brand') return {id:'liuliang-product-ad',name:'刘量产品广告'}
  if(genre==='talk') return {id:'liuliang-koubo-edit',name:'刘量口播剪辑'}
  return {id:'liuliang-film',name:'刘量电影制作'}
}
