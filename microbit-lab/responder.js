//  REQUIRES the flashstorage extension: in MakeCode, Extensions ->
//  paste  github:bsiever/microbit-pxt-flashstorage  -> import.
//  (MakeCode for micro:bit has no built-in readable flash storage.)
//  Note: stored values may be erased when you re-flash the device.
//
// Shows "R" if it doesn't have today's key, a checkmark when it does,
// and a diamond when it has sent the challenge response.

let CHANNEL = 7
let CELL = 1         // this device's team id -- change per team
let STORE = "key" + CELL   // flash key name that holds our key (one per cell)
let KEY = 0          // filled in when we hear our cell's key (or restored from flash)
let haveKey = false

radio.setGroup(CHANNEL)
radio.setTransmitPower(7)
radio.setTransmitSerialNumber(true)   // so the Checker can see which device answered

// On power-up, restore the key from flash if we saved one earlier.
// flashstorage wraps the runtime's flash key/value store (MicroBitStorage).
// It stores strings, and get() returns "" when the key is absent.
let saved = flashstorage.get(STORE)
if (saved != "") {
    KEY = parseInt(saved)
    haveKey = true
    basic.showIcon(IconNames.Yes)     // key survived the reboot -- ready
} else {
    basic.showString("R")             // ready, but no key yet
}

radio.onReceivedValue(function (name, value) {
    if (name == "key" + CELL) {
        // Our cell's key just arrived. Keep it in RAM AND write it to flash
        // so it survives a power loss. Skip the write when it's unchanged
        // (the Sender repeats the key several times) to spare flash wear.
        if (!(haveKey && value == KEY)) {
            KEY = value
            haveKey = true
            flashstorage.put(STORE, "" + value)   // persist across power loss
            basic.showIcon(IconNames.Yes)         // "I hold today's key"
        }
    } else if (name == "chal" + CELL) {
        // The Checker is challenging our cell with a fresh nonce.
        if (haveKey) {
            let nonce = value
            let response = (KEY + nonce) % 1000000   // proof we have the key
            radio.sendValue("resp" + CELL, response)
            basic.showIcon(IconNames.SmallDiamond)   // answered
        }
    }
})
