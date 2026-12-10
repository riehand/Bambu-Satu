import { beforeEach, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({execute:vi.fn(),query:vi.fn(),assert:vi.fn(),transaction:vi.fn()}));
vi.mock("@/lib/dal/context",()=>({
 assertDatabaseActor:mocks.assert,
 databaseTransaction:async(work:(tx:unknown)=>unknown)=>{mocks.transaction();return work({$executeRaw:mocks.execute,$queryRaw:mocks.query});},
 DalError:class extends Error {constructor(public code:string){super(code);}},
}));
import { adminGateway } from "@/lib/admin/runtime";
beforeEach(()=>{vi.resetAllMocks();mocks.execute.mockResolvedValue(0);mocks.query.mockResolvedValue([{value:{saved:true}}]);});
it("sets local timeouts before the parameterized gateway in the verified transaction",async()=>{
 expect(await adminGateway("actor","account-status",{id:"target",active:false})).toEqual({saved:true});
 expect(mocks.assert).toHaveBeenCalledWith("actor","SUPERADMIN");
 expect(mocks.execute.mock.calls.map(args=>args[0].join(""))).toEqual(["SET LOCAL lock_timeout = '2s'","SET LOCAL statement_timeout = '5s'"]);
 expect(mocks.execute.mock.invocationCallOrder[1]).toBeLessThan(mocks.query.mock.invocationCallOrder[0]);
 expect(mocks.query.mock.calls[0].slice(1)).toEqual(["account-status",JSON.stringify({id:"target",active:false})]);
 expect(mocks.transaction).toHaveBeenCalledTimes(1);
});
it("does not run a mutation if setting the timeouts fails",async()=>{
 mocks.execute.mockRejectedValue(new Error("timeout setup failure"));
 await expect(adminGateway("actor","create-period",{})).rejects.toMatchObject({code:"ADMIN_UNAVAILABLE",status:503});
 expect(mocks.query).not.toHaveBeenCalled();expect(mocks.transaction).toHaveBeenCalledTimes(1);
});
it("a lock failure returns a safe error without retrying the mutation",async()=>{
 mocks.query.mockRejectedValue(new Error("raw database details must not escape"));
 await expect(adminGateway("actor","activate-period",{})).rejects.toMatchObject({code:"ADMIN_UNAVAILABLE",status:503});
 expect(mocks.query).toHaveBeenCalledTimes(1);expect(mocks.transaction).toHaveBeenCalledTimes(1);
});
