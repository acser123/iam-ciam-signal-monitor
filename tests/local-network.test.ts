import test from 'node:test'
import assert from 'node:assert/strict'
import {allowAddress} from '../local/network'
test('local collector excludes private, link-local and loopback addresses',()=>{
 for(const address of ['127.0.0.1','::1','::ffff:127.0.0.1','10.1.1.1','192.168.1.1','169.254.169.254','fe80::1','fd00::1'])
  assert.equal(allowAddress(address),false,address)
 assert.equal(allowAddress('1.1.1.1'),true)
})
