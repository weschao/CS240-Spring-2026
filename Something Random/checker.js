// Checker -- press A to challenge.
// Shows a checkmark for each correct answer, an X for each wrong one.

let CHANNEL = 7
// this cell's team id -- must match CELL in responder.js
let CELL = 1
// the day's secret number. Set this before checking.
let KEY = 482913
let ROUNDS = 2000
let nonce = 0
let solved = false
let logLines: string[] = []
let droppedLines = 0
let seen: number[] = []
let lastWrong: number[] = []
let wrongCount: number[] = []
let correctSerials: number[] = []
let banned: number[] = []
let noSerial = 0
let CHECKER_SECRET = control.deviceSerialNumber()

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

let CHECK_KEYS = stretch(CHECKER_SECRET, 12)

function log(line: string, always: boolean) {
    if (always || logLines.length < 40) {
        logLines.push(line)
    } else {
        droppedLines++
    }
}

function summary() {
    let list = ""
    for (let i = 0; i < correctSerials.length; i++) {
        list = list + " " + correctSerials[i]
    }
    log("summary for challenge " + nonce + ": " + correctSerials.length + " correct" + (correctSerials.length > 0 ? " (serials" + list + ")" : "") + ", " + noSerial + " answers without serial", true)
}

input.onButtonPressed(Button.A, function () {
    if (nonce != 0) summary()
    nonce = (randint(0, 32767) << 16) | randint(0, 65535)
    if (nonce == 0) nonce = 1
    solved = false
    seen = []
    lastWrong = []
    wrongCount = []
    correctSerials = []
    noSerial = 0
    basic.clearScreen()
    log("challenge " + nonce, true)
    let chal = packet(2, nonce, mac(CHECK_KEYS, [3, CELL, nonce]))
    for (let index = 0; index < 3; index++) {
        radio.sendBuffer(chal)
        basic.pause(50)
    }
})

input.onButtonPressed(Button.B, function () {
    if (nonce != 0) summary()
})

radio.onReceivedBuffer(function (buf) {
    if (buf.length != 10 || buf[0] != 3 || buf[1] != CELL) return
    if (nonce == 0 || buf.getNumber(NumberFormat.Int32LE, 2) != nonce) return
    let value = buf.getNumber(NumberFormat.Int32LE, 6)
    // I added this to make sure the answer is from the device that received the challenge.
    let who = radio.receivedPacket(RadioPacketProperty.SerialNumber)
    if (who == 0) {
        noSerial++
        if (noSerial <= 3) log("serial 0 answer " + value + " WRONG", false)
        if (!solved) basic.showIcon(IconNames.No, 0)
        return
    }
    if (correctSerials.indexOf(who) >= 0) return
    if (value == mac(CHECK_KEYS, [4, CELL, KEY, nonce, who])) {
        if (correctSerials.length < 64) correctSerials.push(who)
        log("serial " + who + " answer " + value + " CORRECT", true)
        solved = true
        basic.showIcon(IconNames.Yes, 0)
        return
    }
    if (banned.indexOf(who) >= 0) return
    let i = seen.indexOf(who)
    if (i < 0) {
        if (seen.length >= 64) return
        seen.push(who)
        lastWrong.push(value)
        wrongCount.push(1)
    } else {
        if (value == lastWrong[i]) return
        lastWrong[i] = value
        wrongCount[i]++
    }
    log("serial " + who + " answer " + value + " WRONG", false)
    if (i >= 0 && wrongCount[i] >= 3) {
        if (banned.length >= 64) banned.shift()
        banned.push(who)
        log("serial " + who + " BANNED for spamming", true)
    }
    if (!solved) basic.showIcon(IconNames.No, 0)
})

basic.forever(function () {
    while (logLines.length > 0) {
        serial.writeLine(logLines.shift())
    }
    if (droppedLines > 0) {
        serial.writeLine("(" + droppedLines + " log lines dropped)")
        droppedLines = 0
    }
    basic.pause(20)
})

radio.setGroup(CHANNEL)
radio.setTransmitPower(7)
radio.setTransmitSerialNumber(false)
