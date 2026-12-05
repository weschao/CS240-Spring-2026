//  REQUIRES the flashstorage extension: in MakeCode, Extensions ->
//  paste  github:bsiever/microbit-pxt-flashstorage  -> import.
//  (MakeCode for micro:bit has no built-in readable flash storage.)
//  Note: stored values may be erased when you re-flash the device.
//  This algorithm relies on 2 physically inputted secrets:
//   1. the SENDER's serial, used to decrypt the broadcasted key
//   2. the CHECKER's serial, used to make sure the responder is on our team
// EVERY team member should enter both before challenge, since we don't know whose
// device will be left on. They will be restored once the device is powered back
// on. Each time you re-upload this code it will wipe the memory, so re-enter them.
//
// Entry: shows "P" -> type the SENDER's serial as 32 binary digits,
//        most significant bit first: A = 0, B = 1, one LED per bit
//        Then it shows "S" + a 2-digit check code, and "C" to ask for
//        the CHECKER's serial, typed the same way. Then "C" + its check code.
//        Compare both codes with the ones your team expects. I will tell you what
//        to expect.
//        Shake to see both codes again. A+B = start over from the sender serial.
//        If you think you messed up, do this just in case.
// Afterwards:
//   "R"            = serials saved, but no key yet
//   checkmark      = holding today's key
//   small diamond  = answered a challenge
//   Press A (when holding the key) to re-broadcast it, masked, to teammates.

let CHANNEL = 7
let CELL = 1         // this device's team id -- change per team
// CHANGE EVERY CLASS. Must match SALT in sender.js.
let SALT = 20261208
let ROUNDS = 2000
let KEY_STORE = "key" + CELL
let SECRET_STORE = "sec" + CELL
let CHECKER_STORE = "chk" + CELL
let SALT_STORE = "slt" + CELL
let SECRET_LEN = 32
let MY_SERIAL = control.deviceSerialNumber()

let KEY = 0
let haveKey = false
let SECRET = 0
let CHECKER_SECRET = 0
let haveSender = false
let haveChecker = false
let typedBits: number[] = []
let stage = 0
let entering = false
let SEND_KEYS: number[] = []
let CHECK_KEYS: number[] = []
let PAD = 0
let lastNonce = 0
let strikeSerials: number[] = []
let strikeCounts: number[] = []

radio.setGroup(CHANNEL)
radio.setTransmitPower(7)
radio.setTransmitSerialNumber(true)
// Scrambler
function mix(h: number): number {
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
    return h ^ (h >>> 16)
}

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

function deriveKeys() {
    basic.showIcon(IconNames.SmallSquare, 0)
    SEND_KEYS = stretch(SECRET, 11)
    CHECK_KEYS = stretch(CHECKER_SECRET, 12)
    PAD = mac(SEND_KEYS, [1, CELL, SALT])
}

function codeOf(x: number): number {
    return (mix(x ^ 0x5a17c3e) & 0x7fffffff) % 100
}

function showCode(label: string, x: number) {
    let c = codeOf(x)
    basic.showString(label + (c < 10 ? "0" + c : "" + c))
}

function store(name: string, value: string) {
    flashstorage.put(name, value + ";")
}

function load(name: string): string {
    let s = flashstorage.get(name)
    let end = s.indexOf(";")
    return end < 0 ? "" : s.substr(0, end)
}

function bitsToNumber(bits: number[]): number {
    let x = 0
    for (let b of bits) {
        x = (x << 1) | b
    }
    return x
}

function showStatus() {
    if (entering) return
    if (haveKey) {
        basic.showIcon(IconNames.Yes)
    } else {
        basic.showString("R")
    }
}

function startEntry(s: number) {
    entering = false
    stage = s
    typedBits = []
    basic.showString(s == 0 ? "P" : "C")
    basic.clearScreen()
    entering = true
}

function addBit(bit: number) {
    if (!entering) return
    let i = typedBits.length
    typedBits.push(bit)
    // show progress only
    if (i > 0 && i % 25 == 0) basic.clearScreen()
    led.plot(i % 5, Math.idiv(i % 25, 5))
    if (typedBits.length >= SECRET_LEN) {
        entering = false
        if (stage == 0) {
            SECRET = bitsToNumber(typedBits)
            haveSender = true
            store(SECRET_STORE, "" + SECRET)
            showCode("S", SECRET)
            startEntry(1)
        } else {
            CHECKER_SECRET = bitsToNumber(typedBits)
            haveChecker = true
            store(CHECKER_STORE, "" + CHECKER_SECRET)
            showCode("C", CHECKER_SECRET)
            deriveKeys()
            showStatus()
        }
    }
}

function ready(): boolean {
    return !entering && haveSender && haveChecker && SEND_KEYS.length > 0
}

function broadcastKey() {
    let cipher = KEY ^ PAD
    let keyPacket = packet(1, cipher, mac(SEND_KEYS, [2, CELL, SALT, cipher]))
    for (let index = 0; index < 5; index++) {
        radio.sendBuffer(keyPacket)
        basic.pause(100)
    }
    showStatus()
}

function isBanned(who: number): boolean {
    if (who == 0) return false
    let i = strikeSerials.indexOf(who)
    return i >= 0 && strikeCounts[i] >= 5
}

function strike(who: number) {
    if (who == 0) return
    let i = strikeSerials.indexOf(who)
    if (i >= 0) {
        strikeCounts[i]++
        return
    }
    if (strikeSerials.length >= 32) {
        strikeSerials.shift()
        strikeCounts.shift()
    }
    strikeSerials.push(who)
    strikeCounts.push(1)
}

input.onButtonPressed(Button.A, function () {
    if (entering) {
        addBit(0)
    } else if (haveKey && ready()) {
        broadcastKey()
    }
})

input.onButtonPressed(Button.B, function () {
    addBit(1)
})

input.onGesture(Gesture.Shake, function () {
    if (ready()) {
        showCode("S", SECRET)
        showCode("C", CHECKER_SECRET)
        showStatus()
    }
})

input.onButtonPressed(Button.AB, function () {
    startEntry(0)
})

radio.onReceivedBuffer(function (buf) {
    if (!ready() || buf.length != 10 || buf[1] != CELL) return
    let who = radio.receivedPacket(RadioPacketProperty.SerialNumber)
    if (isBanned(who)) return
    let a = buf.getNumber(NumberFormat.Int32LE, 2)
    let b = buf.getNumber(NumberFormat.Int32LE, 6)
    if (buf[0] == 1) {
        let k = a ^ PAD
        if (k < 100000 || k > 999999 || b != mac(SEND_KEYS, [2, CELL, SALT, a])) {
            strike(who)
            return
        }
        if (!(haveKey && k == KEY)) {
            KEY = k
            haveKey = true
            store(SALT_STORE, "" + SALT)
            store(KEY_STORE, "" + k)
            showStatus()
        }
    } else if (buf[0] == 2) {
        if (!haveKey) return
        if (b != mac(CHECK_KEYS, [3, CELL, a])) {
            strike(who)
            return
        }
        if (a == lastNonce) return
        lastNonce = a
        let answer = packet(3, a, mac(CHECK_KEYS, [4, CELL, KEY, a, MY_SERIAL]))
        for (let index = 0; index < 3; index++) {
            radio.sendBuffer(answer)
            basic.pause(50)
        }
        basic.showIcon(IconNames.SmallDiamond, 0)
    }
})

let savedKey = load(KEY_STORE)
if (savedKey != "" && load(SALT_STORE) == "" + SALT) {
    KEY = parseInt(savedKey)
    haveKey = true
}
let savedSender = load(SECRET_STORE)
if (savedSender != "" && savedSender.length <= 11) {
    SECRET = parseInt(savedSender)
    haveSender = true
}
let savedChecker = load(CHECKER_STORE)
if (savedChecker != "" && savedChecker.length <= 11) {
    CHECKER_SECRET = parseInt(savedChecker)
    haveChecker = true
}
if (!haveSender) {
    startEntry(0)
} else if (!haveChecker) {
    startEntry(1)
} else {
    deriveKeys()
    showStatus()
}
