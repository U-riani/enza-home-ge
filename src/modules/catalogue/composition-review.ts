import type {ComponentDraft,DraftComponent} from "./components";
export type ApprovedComposition={version:number;draft_revision:number;components:DraftComponent[];approved_by:string;approved_at:string};
export type ComponentReview={draft:ComponentDraft;approved:ApprovedComposition|null};
/** Compare declared fields rather than relying on JSON object property order. */
export function sameComposition(a:readonly DraftComponent[],b:readonly DraftComponent[]):boolean{
  const key=(c:DraftComponent)=>JSON.stringify([c.erp_id,c.required_quantity,c.barcode,c.internal_code,c.secondary_barcode,c.master_product_id,c.source_present,c.name]);
  const sorted=(rows:readonly DraftComponent[])=>rows.map(key).sort();
  return JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
}
export function approvalProblem(review:ComponentReview):"empty"|"source"|"barcode"|"unchanged"|null{
  const {draft,approved}=review;
  if(draft.revision<1||draft.components.length===0)return "empty";
  if(draft.components.some(c=>c.source_present!==true))return "source";
  if(draft.components.some(c=>!c.barcode?.trim()))return "barcode";
  if(approved&&sameComposition(draft.components,approved.components))return "unchanged";
  return null;
}
