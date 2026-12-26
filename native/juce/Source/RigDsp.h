#pragma once

#include <juce_dsp/juce_dsp.h>
#include "RigModel.h"

namespace ModularSoundTech
{
/** RBJ biquad, transposed direct form II, two channels, allocation-free. */
struct Biquad
{
    float b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
    float z1[2] {}, z2[2] {};

    void reset() noexcept { z1[0] = z1[1] = z2[0] = z2[1] = 0.0f; }
    void setIdentity() noexcept { b0 = 1; b1 = b2 = a1 = a2 = 0; }
    void lowShelf (double sr, double f, double q, double db) noexcept;
    void highShelf (double sr, double f, double q, double db) noexcept;
    void peak (double sr, double f, double q, double db) noexcept;
    void lowPass (double sr, double f, double q) noexcept;
    void highPass (double sr, double f, double q) noexcept;
    void bandPass (double sr, double f, double q) noexcept;

    inline float process (float x, int ch) noexcept
    {
        const float y = b0 * x + z1[ch];
        z1[ch] = b1 * x - a1 * y + z2[ch];
        z2[ch] = b2 * x - a2 * y;
        return y;
    }

private:
    void set (double nb0, double nb1, double nb2, double na0, double na1, double na2) noexcept;
};

/** Live (smoothed) per-slot controls: chain.<i>.{bypassed,primary,tone,level,mix,mode}. */
struct UnitParams
{
    float primary = 0.5f, tone = 0.5f, level = 0.5f, mix = 1.0f;
    int mode = 0;
    bool bypassed = false;
};

/** Per-chunk DSP configuration derived from archetype + controls (see deriveVoice). */
struct Voice
{
    bool comp = false; float compThrDb = 0, compRatio = 1, compAtkMs = 10, compRelMs = 120, compMakeupDb = 0;
    bool gate = false; float gateThrDb = -90;
    float preHpHz = 0;
    float preMidHz = 1000, preMidDb = 0, preMidQ = 0.8f;
    bool shaper = false; float driveDb = 0; int curve = 0; float bias = 0, headroom = 1, sag = 0, shaperOut = 1;
    bool power = false;
    float bassHz = 110, bassDb = 0, midHz = 700, midDb = 0, midQ = 0.7f, trebHz = 3200, trebDb = 0;
    int numPeaks = 0; float peakHz[3] { 1000, 1000, 1000 }, peakDb[3] {};
    float voiceLowDb = 0, voiceHighDb = 0;
    float lpHz = 0; // 0 = off
    bool trem = false; float tremHz = 4, tremDepth = 0; int tremWave = 0;
    bool delay = false; float delayMs = 300, delayFb = 0.3f, delayWet = 0.4f; bool delayTape = false, pingPong = false, delayWetOnly = false;
    int special = 0; // 1 chorus, 2 vibrato, 3 flanger, 4 reverb, 5 auto-wah, 6 octave, 7 mains hum
    float spA = 0, spB = 0, spC = 0;
    float outDb = 0;
    float wetMix = 1, wetLevel = 1;
};

Voice deriveVoice (const SlotDesc&, const UnitParams& smoothed, const float* customKnobValues, double bpm);

/** Procedural cabinet impulse response (48 kHz, mono). flavour: 0 4x12 closed, 1 2x12, 2 1x12 open, 3 bass. */
juce::AudioBuffer<float> makeCabinetIR (int flavour, int micMode);

/** One serpentine-chain slot. All memory is allocated in prepare(); process() never allocates. */
class UnitProcessor
{
public:
    void prepare (double sampleRate, int maxBlock);
    void reset();

    /** In-place on the first numSamples of buf (stereo). osStages: 1 = 2x, 2 = 4x. */
    void process (juce::AudioBuffer<float>& buf, int numSamples, const SlotDesc&, const UnitParams&, int osStages, double bpm);

    int latencyFor (const SlotDesc& d, int osStages) const;

    juce::dsp::Convolution cabinet;
    int loadedCabKey = -1;

private:
    void runChunk (float* l, float* r, int n, double rate, const Voice&, float gStart, float gEnd);
    void updateFilters (const Voice&, double rate);
    float shape (float x, int curve, float bias) const noexcept;
    float lfo (float& phase, float hz, int wave, double rate) noexcept;

    double sr = 44100.0;
    int maxBlock = 512;
    std::unique_ptr<juce::dsp::Oversampling<float>> os2, os4;
    juce::AudioBuffer<float> wet;
    std::vector<float> chunkL, chunkR;

    juce::SmoothedValue<float> sPrimary, sTone, sLevel, sMix, sEngaged;
    std::array<juce::SmoothedValue<float>, kMaxKnobs> sKnob;
    bool primed = false;

    Biquad preHp, preMid, bass, mid, treb, peaks[3], voiceLow, voiceHigh, lp, dc, wah, octLp, cabLow, cabHigh;
    Voice lastVoice; double lastRate = 0; bool filtersValid = false;

    float compEnvDb = -120, gateEnv = 0, gateGain = 1, sagEnv[2] {}, wahEnv = 0, octEnv = 0;
    float tremPhase = 0, modPhase = 0, wowPhase = 0, humPhase = 0;
    bool octFlip = false; float octPrev = 0;

    std::vector<float> delayBuf[2]; int delayWrite = 0;
    std::vector<float> modBuf[2]; int modWrite = 0; float flangerFb[2] {};
    float delayLpState[2] {};
    juce::Reverb reverb;
};
} // namespace ModularSoundTech
