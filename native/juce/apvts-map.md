# FRANKEIN-BOARD APVTS Parameter Map (Schema v3.0.0)

Deterministic 1:1 mapping between the TypeScript Web Audio prototype (`src/state/presetSchema.ts`, `src/dsp/catalog.ts`) and JUCE 8 `AudioProcessorValueTreeState` (`native/juce/Source/PluginProcessor.cpp`).

## 1. Global Rig & Master I/O Safety Parameters
| APVTS ID | Type | Range / Options | Default | Smoothing |
| :--- | :--- | :--- | :--- | :--- |
| `global.inputGainDb` | Float | `-24.0 .. +24.0 dB` | `0.0` | `18ms` |
| `global.masterMix` | Float | `0.0 .. 1.0` | `1.0` | `18ms` |
| `global.outputTrimDb` | Float | `-24.0 .. +12.0 dB` | `0.0` | `18ms` |
| `global.lrBalance` | Float | `-1.0 (L) .. +1.0 (R)` | `0.0` | `18ms` |
| `global.dcBlockEnabled` | Bool | `false`, `true` | `true` | `20 Hz HPF` |
| `global.monoBelowHz` | Choice | `0`, `80`, `120`, `180`, `250` Hz | `80` | Linkwitz-Riley split |
| `global.bpm` | Float | `40 .. 240 BPM` | `118.0` | Step |
| `global.oversampling` | Choice | `eco2x`, `hq4x` | `hq4x` | Shared Pool |
| `global.ecoShedEnabled` | Bool | `false`, `true` | `true` | Auto-shed `>=85%` |
| `global.limiterEnabled` | Bool | `false`, `true` | `true` | `18ms` |
| `global.limiterCeilingDb` | Float | `-6.0 .. -0.1 dBFS` | `-0.5` | Brickwall |
| `global.stereoMode` | Bool | `false`, `true` | `true` | Bus routing |

## 2. Unified Serpentine Pedalboard Signal Chain (`preset.chain[]`)
Only `INPUT` and `OUTPUT` collar rails are fixed (clicking either selects it inline inside the right-hand Inspector). Every unit in `chain[idx]` may be any of the **103 StageFloor Pro models** across **9 categories**:
- Pickups & Inputs (15)
- Dynamics & Utility (10)
- Drive & Amplification (10)
- **Amps & Cabinets (22)**: includes `amp_fender_twin_reverb`, `amp_vox_ac30_tb`, `amp_marshall_jcm800`, `amp_mesa_dual_rect`, `amp_ampeg_svt`, `cab_4x12_vintage_v30`, `cab_2x12_blue_alnico`, `cab_1x12_open_back`, `cab_4x10_bass`, `cab_8x10_bass`, plus original StageFloor Pro heads, tubes, and IR cabs
- Modulation (10)
- Time & Space (10)
- Pitch & Filter (10)
- VocalFX & Bus (10)
- **Misc & Hardware Mods (6)**: `misc_vacuum_tube_stage`, `misc_input_transformer`, `misc_power_sag`, `misc_capacitor_mod`, `misc_ground_hum`, `misc_stereo_matrix`
- Plus any saved `custom:<pedalId>` Custom Pedal enclosure.

| Tree Path | Type | Description |
| :--- | :--- | :--- |
| `chain[i].instanceId` | String | Deterministic unit instance UUID |
| `chain[i].modelId` | String | Catalog model ID or `custom:<pedalId>` |
| `chain[i].bypassed` | Bool | True/soft bypass state |
| `chain[i].params.primary` | Float (`0..1`) | Primary DSP parameter (Drive/Rate/Time/Impedance) |
| `chain[i].params.tone` | Float (`0..1`) | Tone / Resonance / Depth / Decay |
| `chain[i].params.level` | Float (`0..1`) | Output Level / Feedback / Ratio |
| `chain[i].params.mix` | Float (`0..1`) | Dry/Wet parallel blend |
| `chain[i].params.mode` | Int (`0..2`) | 3-way voicing/subdivision/clip switch |
| `chain[i].customParamValues[knobId]` | Float (`0..1`) | Per-instance override for each assigned knob on a mounted Custom Pedal |
| `chain[i].customSwitchValues[switchId]` | Int (`0..2`) | Per-instance override for each assigned 3-way switch on a mounted Custom Pedal |
| `preset.embeddedCustomPedals[]` | Array | Embedded `CustomPedalDefinition` snapshots for all `custom:*` units in `chain[]` so presets remain self-contained across hosts |

## 3. Custom Pedal Enclosure Builder & Full APVTS Descriptors (`CustomPedalDefinition`)
Every knob and switch assigned inside a Custom Pedal persists its complete physical descriptor and DSP binding so both the Board Inspector and JUCE 8 `AudioProcessorValueTreeState` map them 1:1.

| APVTS / ValueTree ID | Type | Range / Options |
| :--- | :--- | :--- |
| `workbench.id` | String | Custom pedal unique ID |
| `workbench.name` | String | Engraved enclosure title |
| `workbench.chassisFinish` | Choice | `raw-aluminum`, `powder-charcoal`, `powder-oxblood`, `powder-green`, `powder-cobalt`, `powder-cream`, `relic-patina` |
| `workbench.boxStyle` | Choice | `1590B`, `1590BB`, `1590XX` |
| `workbench.knobSlotCount` | Choice | `2`, `3`, `4`, `6` |
| `workbench.switchSlotCount` | Choice | `0`, `1`, `2`, `3` |
| `workbench.engaged` | Bool | Footswitch bypass/engage |
| `workbench.knob[0..5].id` | String | Deterministic parameter ID (e.g. `knob_0_od_drive`) |
| `workbench.knob[0..5].label` | String | Inspector & silkscreen label |
| `workbench.knob[0..5].min` / `.max` | Float | Physical APVTS range bounds (e.g. `0..10`, `20..1200 ms`, `-12..+12 dB`) |
| `workbench.knob[0..5].curve` | Choice | `linear`, `log`, `exp`, `step` |
| `workbench.knob[0..5].unit` | String | Display unit (`%`, `ms`, `Hz`, `dB`, `V`, `deg`, etc.) |
| `workbench.knob[0..5].dspBinding` | Object | `{ modelId, paramKey, apvtsId }` deterministic DSP routing target |
| `workbench.knob[0..5].value` | Float | `0.0 .. 1.0` normalized value |
| `workbench.knob[0..5].depth` | Float | `0.0 .. 1.0` modulation/effect depth |
| `workbench.knob[0..5].smoothingMs` | Float | `5.0 .. 50.0 ms` (`setTargetAtTime` / `SmoothedValue`) |
| `workbench.knob[0..5].waveform` | Choice | `sine`, `triangle`, `square` |
| `workbench.knob[0..5].lfoSync` | Choice | `sync`, `free` |
| `workbench.switch[0..2].id` | String | Deterministic switch parameter ID |
| `workbench.switch[0..2].options` | String[3] | 3-way labeled positions (e.g. `['Silicon', 'Germ', 'Clean']`) |
| `workbench.switch[0..2].dspBinding` | Object | `{ modelId, paramKey: 'mode', apvtsId }` |
| `workbench.switch[0..2].activeIndex` | Int | `0`, `1`, `2` |
