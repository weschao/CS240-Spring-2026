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
let SALT = 20261208
let ROUNDS = 2000

// This device's serial
let SECRET = control.deviceSerialNumber()

function ror16(v: number, r: number): number {
    return ((v >> r) | (v << (16 - r))) & 0xffff
}

function rol16(v: number, r: number): number {
    return ((v << r) | (v >> (16 - r))) & 0xffff
}

function speckKeys(key: number[]): number[] {
    let rk: number[] = [key[0]]
    let l: number[] = [key[1], key[2], key[3]]
    let k = key[0]
    for (let i = 0; i < 21; i++) {
        let nl = ((k + ror16(l[i], 7)) & 0xffff) ^ i
        l.push(nl)
        k = rol16(k, 2) ^ nl
        rk.push(k)
    }
    return rk
}

function speck(rk: number[], block: number): number {
    let x = (block >>> 16) & 0xffff
    let y = block & 0xffff
    for (let i = 0; i < 22; i++) {
        x = ((ror16(x, 7) + y) & 0xffff) ^ rk[i]
        y = rol16(y, 2) ^ x
    }
    return (x << 16) | y
}

function mac(rk: number[], words: number[]): number {
    let h = 0
    for (let i = 0; i < words.length; i++) {
        h = speck(rk, h ^ words[i])
    }
    return h
}

function stretch(secret: number, label: number): number[] {
    let key = [secret & 0xffff, (secret >>> 16) & 0xffff, label & 0xffff, (label >>> 16) & 0xffff]
    for (let i = 0; i < ROUNDS; i++) {
        let rk = speckKeys(key)
        let a = speck(rk, i) ^ i
        let b = speck(rk, ~i) ^ ~i
        key = [a & 0xffff, (a >>> 16) & 0xffff, b & 0xffff, (b >>> 16) & 0xffff]
    }
    return speckKeys(key)
}

function packet(type: number, a: number, b: number): Buffer {
    let buf = pins.createBuffer(10)
    buf[0] = type
    buf[1] = CELL
    buf.setNumber(NumberFormat.Int32LE, 2, a)
    buf.setNumber(NumberFormat.Int32LE, 6, b)
    return buf
}

let SEND_KEYS = stretch(SECRET, 11)

input.onButtonPressed(Button.A, function () {
    let cipher = KEY ^ mac(SEND_KEYS, [1, CELL, SALT])
    let keyPacket = packet(1, cipher, mac(SEND_KEYS, [2, CELL, SALT, cipher]))
    for (let index = 0; index < 5; index++) {
        //repitition for redundancy
        radio.sendBuffer(keyPacket)
        basic.pause(100)
    }
    basic.showIcon(IconNames.Yes)
})

radio.setGroup(CHANNEL)
radio.setTransmitPower(7)
radio.setTransmitSerialNumber(false)
// "S" = Sender is ready
basic.showString("S")
