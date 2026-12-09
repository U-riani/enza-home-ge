"use client";

import { AdminEmpty, AdminIcon, AdminStatus } from "./primitives";

export type VariantListItem = {
  key: string;
  label: string;
  count: number;
  warning?: string;
};

export function VariantList({items,selected,onSelect,disabled=false,emptyTitle="ჯგუფი ვერ მოიძებნა"}:{
  items:readonly VariantListItem[];
  selected?:string;
  onSelect:(key:string)=>void;
  disabled?:boolean;
  emptyTitle?:string;
}) {
  return <div className="ad-variant-list" role="group" aria-label="ჯგუფების სია">
    {items.length===0?<AdminEmpty title={emptyTitle}/>:items.map(item=><button type="button" key={item.key}
      className="ad-variant-list-item" aria-pressed={selected===item.key} disabled={disabled}
      onClick={()=>onSelect(item.key)}>
      <span className="min-w-0 grid gap-1"><strong className="break-words">{item.label}</strong>
        <span className="ad-hint">{item.count} პროდუქტი</span>
        {item.warning&&<span><AdminStatus tone="warning">{item.warning}</AdminStatus></span>}
      </span>
      <AdminIcon name="right" width={16} height={16}/>
    </button>)}
  </div>;
}
