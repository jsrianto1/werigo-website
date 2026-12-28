import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planRentalImport, openSourceRentals, WERIGO_SHEET} from '../src/ops/lib/rental-source.ts';

const cases=[
 ['athena',['Athena',' ATHENA ','athena']],
 ['victory',['Victory',' VICTORY ','victory']],
 ['edpower',['EdPower',' ED POWER ','edpower','ed-power']],
 ['bees',['Bees',' BEES ','bees']],
 ['bees-pro',['Bees Pro','bees-pro','BEESPRO',' BEES PRO ','bees_pro']],
 ['tank',['Tank',' TANK ','tank']],
];
const unit=(model,number=1,vin='TESTVIN'+number,engine='TESTENGINE'+number,note='ON RENTAL')=>
 [number,model,'Black',engine,vin,note];
const rental=(model,number=1,vin='TESTVIN'+number,engine='TESTENGINE'+number,status='Delivered')=>
 [number,'1/11/2026','3/11/2026','Test sales',status,'Test customer '+number,model,'Black',1,2,100000,200000,'Direct','Cash',engine,vin,'Showroom'];
const snapshot=(units=[],rentals=[])=>({
 source_id:WERIGO_SHEET,
 unit_rows:[['No','Model','Color','Engine Number','VIN Number'],...units],
 rental_rows:[['No','Start','End','Sales','Status','Nama Leads'],...rentals],
});
const plan=(units=[],rentals=[],existingUnits=[],existingCustomers=[],sales=[])=>
 planRentalImport(snapshot(units,rentals),existingUnits,existingCustomers,sales);
const flags=r=>JSON.parse(r.flags);
const ids=r=>JSON.parse(r.unit_ids);

for(const [canonical,aliases] of cases){
 for(const alias of aliases){
  test('inventory: '+JSON.stringify(alias)+' -> '+canonical,()=>{
   const result=plan([unit(alias)]);
   assert.equal(result.units.length,1);
   assert.equal(result.units[0].model,canonical);
   assert.equal(result.units[0].id,'gunit:TESTVIN1');
   assert.equal(result.units[0].code,'WRG-'+canonical.toUpperCase()+'-1');
   assert.equal(result.units[0].usage,'rental');
   assert.equal(result.units[0].state,'ready');
  });
  test('rental: '+JSON.stringify(alias)+' -> '+canonical,()=>{
   const existing={id:'existing-unit',model:canonical,vin:'TESTVIN1',engine_number:'TESTENGINE1',color:'Black',notes:''};
   const result=plan([],[rental(alias)],[existing]);
   const record=result.rentals[0];
   assert.equal(record.model,canonical);
   assert.deepEqual(ids(record),[existing.id]);
   assert.deepEqual(flags(record),[]);
   assert.equal(JSON.parse(record.source_data).values[6],alias);
   assert.equal(record.revenue,200000);
   assert.equal(record.source_status,'Delivered');
   assert.equal(record.followup_state,'open');
   assert.equal(openSourceRentals({rental_records:result.rentals},existing.id).length,1);
  });
 }
}

test('mixed spreadsheet: all six models retain distinct slugs, units and source values',()=>{
 const units=cases.map(([_,aliases],i)=>unit(aliases[0],i+1));
 const rentals=cases.map(([_,aliases],i)=>rental(aliases.at(-1),i+1));
 const result=plan(units,rentals);
 assert.deepEqual(result.units.map(u=>u.model),cases.map(([slug])=>slug));
 assert.deepEqual(result.rentals.map(r=>r.model),cases.map(([slug])=>slug));
 assert.equal(new Set(result.units.map(u=>u.id)).size,6);
 assert.equal(result.customers.length,6);
 for(let i=0;i<6;i++){
  assert.deepEqual(ids(result.rentals[i]),[result.units[i].id]);
  assert.deepEqual(flags(result.rentals[i]),[]);
  assert.deepEqual(JSON.parse(result.rentals[i].source_data).values,rentals[i]);
 }
});

for(const [canonical,aliases] of cases){
 test('existing canonical '+canonical+' inventory and customer are reused unchanged',()=>{
  const old={id:'existing-unit',code:'ORIGINAL-CODE',model:canonical,vin:'Test-VIN1',engine_number:'TESTENGINE1',color:'Black',usage:'rental',state:'ready',notes:''};
  const customer={id:'existing-customer',name:'Test customer 1',phone:'unchanged'};
  const original=structuredClone({old,customer});
  const result=plan([unit(aliases[0])],[rental(aliases.at(-1))],[old],[customer]);
  assert.equal(result.units.length,0);
  assert.equal(result.customers.length,0);
  assert.equal(result.rentals[0].customer_id,customer.id);
  assert.deepEqual(ids(result.rentals[0]),[old.id]);
  assert.deepEqual(flags(result.rentals[0]),[]);
  assert.deepEqual({old,customer},original);
 });
}

test('Bees Pro engine fallback uses canonical model and never selects ordinary Bees',()=>{
 const existing=[
  {id:'bees',model:'bees',vin:'OTHER-VIN',engine_number:'TESTENGINE1',color:'Black',notes:''},
  {id:'pro',model:'bees-pro',vin:'PRO-VIN',engine_number:'TESTENGINE1',color:'Black',notes:''},
 ];
 const result=plan([],[rental('BEESPRO',1,'NOT-IN-STOCK')],existing);
 assert.deepEqual(ids(result.rentals[0]),['pro']);
 assert.deepEqual(flags(result.rentals[0]),['vin_engine_match_only']);
});

test('VIN conflict cannot silently relabel existing Bees as Bees Pro',()=>{
 const existing=[{id:'bees',model:'bees',vin:'TESTVIN1',engine_number:'TESTENGINE1',color:'Black',notes:''}];
 assert.throws(()=>plan([unit('Bees Pro')],[],existing),/Existing inventory model conflicts with spreadsheet VIN\./);
 const result=plan([],[rental('Bees Pro')],existing);
 assert.deepEqual(ids(result.rentals[0]),['bees']);
 assert.ok(flags(result.rentals[0]).includes('model_conflict'));
});

test('finance reconciliation uses canonical Bees Pro slug',()=>{
 const sale={id:'werigo:2026-11-11:Complete RO-Werigo:18',category:'completed',model:'bees-pro',vin:'TESTVIN1',start_date:'2026-11-01',end_date:'2026-11-03',amount_idr:200000};
 const result=plan([unit('Bees Pro')],[rental('bees-pro',1,'TESTVIN1','TESTENGINE1','Done')],[],[],[sale]);
 assert.deepEqual(JSON.parse(result.rentals[0].finance_ids),[sale.id]);
 assert.deepEqual(flags(result.rentals[0]),[]);
 assert.equal(openSourceRentals({rental_records:result.rentals}).length,0);
 const conflict=plan([unit('Bees Pro')],[rental('BEESPRO',1,'TESTVIN1','TESTENGINE1','Done')],[],[],[{...sale,model:'bees'}]);
 assert.ok(flags(conflict.rentals[0]).includes('finance_unit_conflict'));
});

test('existing stock usage and availability rules remain unchanged',()=>{
 const result=plan([unit('Bees Pro',1,undefined,undefined,'JUAL RTO'),unit('Tank',2,undefined,undefined,'Operasional'),unit('Athena',3,undefined,undefined,'Showroom')]);
 assert.deepEqual(result.units.map(u=>[u.model,u.usage,u.state]),[
  ['bees-pro','sold','inactive'],['tank','internal','inactive'],['athena','rental','ready'],
 ]);
});

for(const invalid of ['','unknown','bees-pro-plus','tank-pro','constructor',null]){
 test('unknown inventory model rejected: '+JSON.stringify(invalid),()=>{
  assert.throws(()=>plan([unit('Athena'),unit(invalid,2)]),/Unknown motorcycle model\./);
 });
 test('unknown rental model rejected: '+JSON.stringify(invalid),()=>{
  assert.throws(()=>plan([unit('Athena')],[rental('Athena'),rental(invalid,2)]),/Unknown motorcycle model\./);
 });
}
