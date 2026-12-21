# JUCE 8 WebView2 / WKWebView Bridge Contract

This contract defines how the React/Vite UI in `src/` connects cleanly to JUCE 8 `WebBrowserComponent` (`juce_gui_extra`) during native VST3 / AU / Standalone compilation in Abacus AI.

## 1. State Serialization
- Single deterministic JSON schema: `FrankeinBoardPreset` (`schemaVersion: "3.0.0"`).
- In web prototype mode, state persists via `localStorage` (`src/state/storage.ts`).
- In JUCE 8 native mode, `window.__JUCE__` native functions override storage hooks to forward APVTS XML / ValueTree blobs to `getStateInformation()` and `setStateInformation()`.

## 2. Real-Time Parameter Updates
- Continuous rotary knob drags call `setParameter(apvtsId, normalizedValue, smoothingMs)`.
- Web Audio uses `AudioParam.setTargetAtTime(target, now, smoothingMs / 1000)`.
- JUCE 8 C++ maps directly to `juce::RangedAudioParameter::setValueNotifyingHost()` backed by `juce::SmoothedValue<float>` and `juce::ScopedNoDenormals`.

## 3. DSP Topology Parity
1. **3-Band Linkwitz-Riley 4th-Order Crossovers**: 250 Hz / 2500 Hz cascaded 2nd-order Butterworth sections (`src/dsp/crossovers.ts` ↔ `juce::dsp::LinkwitzRileyFilter<float>`).
2. **Shared Oversampling Pool**: Eco 2x / HQ 4x polyphase IIR oversampling for tube & drive nonlinear stages (`src/dsp/oversampler.ts` ↔ `juce::dsp::Oversampling<float>`).
3. **Pickup Voicing**: 15 impedance-matched RLC peak/shelf biquad profiles (`src/dsp/pickupVoicing.ts`).
4. **Output Safety**: 20 Hz DC-blocking HPF + `-0.5 dBFS` brickwall output limiter (`src/dsp/limiter.ts` ↔ `juce::dsp::Limiter<float>`).
5. **Telemetry**: 24 fps lock-free ring buffer pushes VU dB, 64-bin FFT RTA magnitudes, limiter gain reduction, and CPU threshold percentage (>= 85% triggers Eco Shed alert).
