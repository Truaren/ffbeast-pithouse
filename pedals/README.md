# Adding your own pedals

A pedal definition is a folder with a `pedal.json` file. Put your folder here,
so updates do not remove it:

```text
{PEDALS_DIR}
```

Restart the app, choose your pedals under **Config** and press **Load**.

## Example

`My Pedals/pedal.json`:

```json
{
  "name": "My Pedals",
  "vendorId": "0x1209",
  "productId": "0xf00d",
  "throttle": { "offset": 1, "bytes": 2, "max": 4095 },
  "brake": { "offset": 3, "bytes": 2, "max": 4095 },
  "clutch": { "offset": 5, "bytes": 2, "max": 4095 }
}
```

## USB IDs

In Windows, open **Device Manager**, find the pedals, then **Properties**,
**Details**, **Hardware Ids**. `USB\VID_1209&PID_F00D` means `"0x1209"` and
`"0xf00d"`.

## Pedals

Leave out a pedal you do not have.

| Field      | Meaning                                                          |
| ---------- | ---------------------------------------------------------------- |
| `offset`   | Position of the value in the USB report; the report ID is byte 0 |
| `bytes`    | Size of the value: 1, 2 or 3                                     |
| `max`      | Highest raw value, often 255, 1023, 4095 or 65535                |
| `min`      | Lowest raw value, 0 if left out                                  |
| `inverted` | `true` if the value falls when the pedal is pressed              |

If a pedal shows nothing or jumps, try other offsets. **Debug Record** saves the
raw values to a file.

Calibration and dead zones are kept by the app. Pedals that store them
themselves need a `deviceConfig`; see the bundled `FEEL-VR Pedals Lite`.

## Plugins from version 4

`index.js` plugins no longer work. Copy the USB IDs and limits from
`DEVICE_INFO` and `DEFAULT_RAW_LIMITS`, and the offsets from `parseRaw`.
