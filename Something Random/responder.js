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
let SALT = 20261204
let KEY_STORE = "key" + CELL
let SECRET_STORE = "sec" + CELL
let CHECKER_STORE = "chk" + CELL
let SALT_STORE = "slt" + CELL
let SECRET_LEN = 32
let CHECK_BITS = 10
let MSG_BITS = 30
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
let recent: number[] = []

radio.setGroup(CHANNEL)
radio.setTransmitPower(7)
radio.setTransmitSerialNumber(true)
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

function decodeKey(value: number): number {
    let v = value ^ secretMask()
    let k = v >> CHECK_BITS
    if (k < 100000 || k > 999999) return -1
    if ((v & ((1 << CHECK_BITS) - 1)) != checkBits(k)) return -1
    return k
}

function tagOf(c: number): number {
    return mix(mix(c ^ mix(SECRET ^ 0x3c6ef372)) ^ SALT)
}

function proof(k: number, nonce: number, serial: number, checkerSecret: number): number {
    let h = mix(k)
    h = mix(h ^ nonce)
    h = mix(h ^ serial)
    h = mix(h ^ checkerSecret)
    return (h & 0x7fffffff) % 1000000
}

function codeOf(x: number): number {
    return (mix(x ^ 0x5a17c3e) & 0x7fffffff) % 100
}

function showCode(label: string, x: number) {
    let c = codeOf(x)
    basic.showString(label + (c < 10 ? "0" + c : "" + c))
}

function bitsToNumber(bits: number[]): number {
    let x = 0
    for (let b of bits) {
        x = (x << 1) | b
    }
    return x
}

function bitsToString(bits: number[]): string {
    let s = ""
    for (let b of bits) {
        s = s + b
    }
    return s
}

function stringToBits(s: string): number[] {
    let bits: number[] = []
    for (let j = 0; j < s.length; j++) {
        bits.push(s.charAt(j) == "1" ? 1 : 0)
    }
    return bits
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
            flashstorage.put(SECRET_STORE, bitsToString(typedBits))
            showCode("S", SECRET)
            startEntry(1)
        } else {
            CHECKER_SECRET = bitsToNumber(typedBits)
            haveChecker = true
            flashstorage.put(CHECKER_STORE, bitsToString(typedBits))
            showCode("C", CHECKER_SECRET)
            showStatus()
        }
    }
}

function ready(): boolean {
    return !entering && haveSender && haveChecker
}

function broadcastKey() {
    let cipher = encodeKey(KEY)
    for (let index = 0; index < 5; index++) {
        radio.sendValue("key" + CELL, cipher)
        radio.sendValue("tag" + CELL, tagOf(cipher))
        basic.pause(100)
    }
    showStatus()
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

radio.onReceivedValue(function (name, value) {
    if (name == "key" + CELL) {
        if (!ready()) return
        if (decodeKey(value) < 0) return
        if (recent.indexOf(value) < 0) {
            recent.push(value)
            if (recent.length > 4) recent.shift()
        }
    } else if (name == "tag" + CELL) {
        if (!ready()) return
        for (let c of recent) {
            if (tagOf(c) == value) {
                let k = decodeKey(c)
                if (!(haveKey && k == KEY)) {
                    KEY = k
                    haveKey = true
                    flashstorage.put(SALT_STORE, "" + SALT)
                    flashstorage.put(KEY_STORE, "" + k)
                    showStatus()
                }
                return
            }
        }
    } else if (name == "chal" + CELL) {
        if (haveKey && ready()) {
            radio.sendValue("resp" + CELL, proof(KEY, value, MY_SERIAL, CHECKER_SECRET))
            basic.showIcon(IconNames.SmallDiamond)
        }
    }
})

let savedKey = flashstorage.get(KEY_STORE)
if (savedKey != "" && flashstorage.get(SALT_STORE) == "" + SALT) {
    KEY = parseInt(savedKey)
    haveKey = true
}
let savedSender = flashstorage.get(SECRET_STORE)
if (savedSender.length == SECRET_LEN) {
    SECRET = bitsToNumber(stringToBits(savedSender))
    haveSender = true
}
let savedChecker = flashstorage.get(CHECKER_STORE)
if (savedChecker.length == SECRET_LEN) {
    CHECKER_SECRET = bitsToNumber(stringToBits(savedChecker))
    haveChecker = true
}
if (!haveSender) {
    startEntry(0)
} else if (!haveChecker) {
    startEntry(1)
} else {
    showStatus()
}
