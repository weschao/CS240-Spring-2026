// A  = challenge the current cell with a fresh nonce
// B  = move on to the next cell
// 
// Plug the Checker into a computer and open the MakeCode console
// to see the serial number of the answering device (for the +5 scoring).
// 
// ============================================================
input.onButtonPressed(Button.A, function () {
    // send a random number
    nonce = Math.randomRange(100000, 999999)
    // expect back that number plus today's key
    expected = (cellKeys[currentCell] + nonce) % 1000000
    radio.sendValue("chal" + currentCell, nonce)
    basic.showNumber(currentCell)
})
input.onButtonPressed(Button.B, function () {
    // sweep to the next cell
    currentCell = currentCell + 1
    basic.showNumber(currentCell)
})
radio.onReceivedValue(function (name, value) {
    if (name == "resp" + currentCell) {
        who = radio.receivedPacket(RadioPacketProperty.SerialNumber)
        if (value == expected) {
            // correct proof
            basic.showIcon(IconNames.Yes)
        } else {
            // wrong proof
            basic.showIcon(IconNames.No)
        }
        // Log the answering device's serial + whether it was correct, for scoring.
        // If 'who' belongs to another cell, that cell earns +5.
        serial.writeValue("device", who)
        serial.writeValue("correct", value == expected ? 1 : 0)
    }
})
let who = 0
let nonce = 0
let currentCell = 0
let cellKeys: number[] = []
let expected = 0
let CHANNEL = 7
// The instructor's private copy of each cell's key. Index = cell id; [0] is unused.
cellKeys = [
0,
482913,
771002,
155630
]
radio.setGroup(CHANNEL)
radio.setTransmitPower(7)
currentCell = 1
basic.showNumber(currentCell)
