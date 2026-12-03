// Checker -- press A to challenge.
// Shows a checkmark for each correct answer, an X for each wrong one.

let CHANNEL = 7
// this cell's team id -- must match CELL in responder.js
let CELL = 1
// the day's secret number. Set this before checking.
let KEY = 482913
let nonce = 0
let solved = false
let CHECKER_SECRET = control.deviceSerialNumber()

//scrambler
function mix(h: number): number {
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
    return h ^ (h >>> 16)
}

function proof(k: number, n: number, serial: number, checkerSecret: number): number {
    let h = mix(k)
    h = mix(h ^ n)
    h = mix(h ^ serial)
    h = mix(h ^ checkerSecret)
    return (h & 0x7fffffff) % 1000000
}

input.onButtonPressed(Button.A, function () {
    nonce = Math.randomRange(100000, 999999)
    solved = false
    basic.clearScreen()
    radio.sendValue("chal" + CELL, nonce)
})

radio.onReceivedValue(function (name, value) {
    if (name == "resp" + CELL) {
        // I added this to make sure the answer is from the device that received the challenge.
        let who = radio.receivedPacket(RadioPacketProperty.SerialNumber)
        if (who != 0 && value == proof(KEY, nonce, who, CHECKER_SECRET)) {
            solved = true
            basic.showIcon(IconNames.Yes)
        } else if (!solved) {
            basic.showIcon(IconNames.No)
        }
    }
})

radio.setGroup(CHANNEL)
radio.setTransmitPower(7)
radio.setTransmitSerialNumber(false)
