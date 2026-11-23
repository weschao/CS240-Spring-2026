// "S" = Sender is ready
// Press A to broadcast the key to anyone listening on the channel.
input.onButtonPressed(Button.A, function () {
    for (let index = 0; index < 5; index++) {
        // radio is lossy: repeat for reliability
        // e.g. name "key1", value = the key
        radio.sendValue("key" + CELL, KEY)
        basic.pause(100)
    }
    // sent
    basic.showIcon(IconNames.Yes)
})
let KEY = 0
let CELL = 0
let CHANNEL = 7
// this cell's team id (1, 2, 3, ...) -- change per team
CELL = 1
// the day's secret number. Instructor sets this before seeding.
KEY = 482913
radio.setGroup(CHANNEL)
radio.setTransmitPower(7)
// "S" = Sender is ready
basic.showString("S")
