# Sample files

Small files the studio pages use so every call works on first run. Nothing here is sent anywhere until you press Run, and then only to your own AWS account.

| File | Used by | Source and licence |
| --- | --- | --- |
| `images/dog.jpg` | Rekognition | [Dog in Chacachacare.jpg](https://commons.wikimedia.org/wiki/File:Dog_in_Chacachacare.jpg) by Wilfredo Rodríguez, Wikimedia Commons, **CC0** (resized to 1280 px wide) |
| `images/street-sign.jpg` | Rekognition | [Street sign in San Ramón, Costa Rica.jpg](https://commons.wikimedia.org/wiki/File:Street_sign_in_San_Ram%C3%B3n,_Costa_Rica.jpg) by Bernard Gagnon, Wikimedia Commons, **CC0** (resized) |
| `images/people.jpg` | Rekognition | [NASA Group 21.jpg](https://commons.wikimedia.org/wiki/File:NASA_Group_21.jpg), Wikimedia Commons, **public domain** (US government work; resized) |
| `documents/invoice.png` | Textract | Generated for this project (a made-up invoice). |
| `documents/invoice.png.json` | Textract (AWS CLI) | The same invoice as `{"Bytes": "<base64>"}`: the CLI cannot read a local file inside `--document`, but it can read this JSON file. |
| `audio/greeting.wav` | Transcribe | Synthetic speech made with the Windows speech engine (one voice, 15 s). |
| `audio/conversation.wav` | Transcribe | Synthetic two-voice phone call (41 s), good for speaker labels. |

The photos show real people only in the NASA group portrait, a public-domain US government image. Replace any file, or point a field at your own file path.
