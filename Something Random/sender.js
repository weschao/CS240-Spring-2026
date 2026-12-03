// Sender masks the key with a secret only our team knows: this micro:bit's
// own serial number.
//
// Shows "S" when ready. Press A to broadcast the (masked) key.

let CHANNEL = 7
// this cell's team id (1, 2, 3, ...) -- change per team
let CELL = 1
// the day's secret number. Instructor sets this before seeding.
let KEY = 482913
// CHANGE EVERY CLASS. Must match SALT in responder.js.
let SALT = 20261204

let CHECK_BITS = 10
let MSG_BITS = 30 // 20 key bits + CHECK_BITS

// This device's serial
let SECRET = control.deviceSerialNumber()

// Scrambler
function mix(h: number): number {
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
    return h ^ (h >>> 16)
}

function secretMask(): number {
    return mix(mix(SECRET) ^ SALT) & ((1 << MSG_BITS) - 1)
}

function checkBits(k: number): number {
    return mix(k ^ secretMask()) & ((1 << CHECK_BITS) - 1)
}

function encodeKey(k: number): number {
    return ((k << CHECK_BITS) | checkBits(k)) ^ secretMask()
}

function tagOf(c: number): number {
    return mix(mix(c ^ mix(SECRET ^ 0x3c6ef372)) ^ SALT)
}

input.onButtonPressed(Button.A, function () {
    let cipher = encodeKey(KEY)
    for (let index = 0; index < 5; index++) {
        //repitition for redundancy
        radio.sendValue("key" + CELL, cipher)
        radio.sendValue("tag" + CELL, tagOf(cipher))
        basic.pause(100)
    }
    basic.showIcon(IconNames.Yes)
})

radio.setGroup(CHANNEL)
radio.setTransmitPower(7)
radio.setTransmitSerialNumber(false)
// "S" = Sender is ready
basic.showString("S")
