import {AdminCard,AdminTable,AdminStatus,AdminEmpty} from "./ui/primitives";
import {ReadFailure} from "./ReadFailure";
import {read} from "@/lib/admin-read";
import {listBatches} from "@/lib/master-import";
import {formatDateTime} from "@/lib/format";
export async function ProductImportHistory(){
  const {value:batches,error}=await read(listBatches(20),[]);
  if(error)return <ReadFailure what="იმპორტის ისტორია" error={error}/>;
  return <AdminCard>{!batches.length?<AdminEmpty title="იმპორტი ჯერ არ შესრულებულა"/>:<AdminTable label="იმპორტის ისტორია"><thead><tr><th>ფაილი</th><th>თარიღი</th><th>დამატებული</th><th>განახლებული</th><th>სტატუსი</th></tr></thead><tbody>{batches.map(b=><tr key={b.id}><td>{b.file_name}</td><td>{formatDateTime(b.created_at)}</td><td>{b.rows_created}</td><td>{b.rows_updated}</td><td><AdminStatus tone={b.status==="APPLIED"?"success":b.status==="STAGED"?"warning":"neutral"}>{b.status==="APPLIED"?"დადასტურებული":b.status==="STAGED"?"მოლოდინში":"გაუქმებული"}</AdminStatus></td></tr>)}</tbody></AdminTable>}</AdminCard>;
}
