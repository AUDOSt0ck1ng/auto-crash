import test from 'node:test'
import assert from 'node:assert/strict'
import {isOwner,ownerPlugin} from '../server/owner.mjs'

const from=(host,remoteAddress='::1',more={})=>({headers:{host,...more},socket:{remoteAddress}})
test('only the page opened as this computer itself belongs to the owner',()=>{
  for(const host of ['localhost:5173','127.0.0.1:5173','[::1]:5173'])assert.ok(isOwner(from(host)),host)
  assert.ok(isOwner(from('localhost:5173','::ffff:127.0.0.1')))
  for(const host of ['friend.localhost:5173','192.168.1.5:5173','example.com','localhost.example.com',undefined])assert.ok(!isOwner(from(host)),String(host))
  assert.ok(!isOwner(from('localhost:5173','192.168.1.7')),'a made-up host name does not help')
  assert.ok(!isOwner(from('localhost:5173','::1',{'x-forwarded-for':'203.0.113.4'})),'a tunnel')
})
test('friends reach the rooms and the game, not what the owner keeps',()=>{
  let guard
  ownerPlugin().configureServer({middlewares:{use(run){guard=run}}})
  const passes=(url,host)=>{
    let passed=false
    const res={end(){}}
    guard({url,...from(host)},res,()=>{passed=true})
    assert.equal(res.statusCode,passed?undefined:404)
    return passed
  }
  const mine=['/api/favorites','/api/car-cards/1','/api/commentary/status?refresh=1','/api/github/community','/API/favorites','/api/roomsother']
  for(const url of mine){
    assert.ok(passes(url,'localhost:5173'),url)
    assert.ok(!passes(url,'friend.localhost:5173'),url)
  }
  for(const url of ['/','/src/main.ts','/api/rooms','/api/rooms/K7QX','/api/rooms?x=1'])assert.ok(passes(url,'friend.localhost:5173'),url)
})
