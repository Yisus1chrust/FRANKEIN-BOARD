#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_dsp/juce_dsp.h>
#include <juce_events/juce_events.h>
#include "RigModel.h"
#include "RigDsp.h"

namespace ModularSoundTech
{
/**
 * FRANKEIN-BOARD processor.
 *  - APVTS mirrors src/App.tsx buildApvtsMap(): global.*, workbench.*, chain.<0..15>.{bypassed,primary,tone,level,mix,mode}
 *  - Rig structure (model ids, order, custom enclosure assignments) arrives as the UI's syncState JSON, is stored
 *    in the APVTS ValueTree (property "rigPayload") and handed to the audio thread through a lock-free triple buffer.
 *  - processBlock: input -> chain slots in UI order -> master mix -> DC HPF -> trim -> brickwall limiter (<= ceiling).
 */
class FrankeinBoardAudioProcessor : public juce::AudioProcessor,
                                    private juce::AudioProcessorValueTreeState::Listener,
                                    private juce::AsyncUpdater,
                                    private juce::Timer
{
public:
    static constexpr int kStateSchemaVersion = 2;

    FrankeinBoardAudioProcessor();
    ~FrankeinBoardAudioProcessor() override;

    void prepareToPlay (double sampleRate, int samplesPerBlock) override;
    void releaseResources() override;

    bool isBusesLayoutSupported (const BusesLayout& layouts) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return "FRANKEIN-BOARD"; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 2.5; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return "TUBE DRIVE & ECHO"; }
    void changeProgramName (int, const juce::String&) override {}

    void getStateInformation (juce::MemoryBlock& destData) override;
    void setStateInformation (const void* data, int sizeInBytes) override;

    static juce::AudioProcessorValueTreeState::ParameterLayout createParameterLayout();
    juce::AudioProcessorValueTreeState apvts;

    //== Web bridge (message thread) ==========================================
    /** Single entry point for the web page's backend events (frankeinSync / frankeinSetParameter / frankeinReady).
        Returns true when the event was "frankeinReady" (page acknowledged hydration). */
    bool handleBridgeEvent (const juce::String& eventId, const juce::var& payload);
    /** Payload of window.__JUCE__.syncState(json): { rig, workbench, apvts, archetypes }. */
    void applyUiSync (const juce::String& json);
    /** window.__JUCE__.setParameter(id, value): value in real units (dB, bpm, Hz, 0/1). */
    bool setParameterFromUi (const juce::String& id, double value);
    /** Rig preset JSON last received from the UI (or restored from the session), empty if none. */
    juce::String getUiStateJson() const;
    bool hasAuthoritativeState() const;
    /** All APVTS values in the UI's real units, keyed exactly like buildApvtsMap(). */
    juce::var makeUiParameterMap() const;
    /** True once after a host/automation change that the UI has not seen yet. */
    bool consumeUiRefreshRequest() { return uiRefreshRequested.exchange (false); }
    /** Loads cabinet IRs for slots whose (flavour, mic mode) changed. Message thread / non-audio thread. */
    void refreshCabinets();

    struct Meters { float rms = 0, peak = 0, grDb = 0, latencyMs = 0; };
    Meters readMeters() const;

    int getCurrentChainLatency() const { return latencyTarget.load(); }

private:
    void parameterChanged (const juce::String& parameterID, float newValue) override;
    void handleAsyncUpdate() override;
    void timerCallback() override;
    void publishRigPayload (const juce::var& payload, const juce::String& rigJson);
    void restoreRigFromState();
    int computeChainLatency (const RigSnapshot&, int osStages) const;

    struct ChainParams
    {
        std::atomic<float>* bypassed = nullptr; std::atomic<float>* primary = nullptr; std::atomic<float>* tone = nullptr;
        std::atomic<float>* level = nullptr; std::atomic<float>* mix = nullptr; std::atomic<float>* mode = nullptr;
    };
    std::array<ChainParams, kMaxSlots> chainParams {};
    std::atomic<float>* pInputDb = nullptr; std::atomic<float>* pMasterMix = nullptr; std::atomic<float>* pOutDb = nullptr;
    std::atomic<float>* pBpm = nullptr; std::atomic<float>* pOversampling = nullptr; std::atomic<float>* pEcoShed = nullptr;
    std::atomic<float>* pLimOn = nullptr; std::atomic<float>* pLimCeil = nullptr; std::atomic<float>* pBalance = nullptr;
    std::atomic<float>* pDcOn = nullptr; std::atomic<float>* pMonoBelow = nullptr;

    SnapshotTripleBuffer rigBuffer;
    std::array<UnitProcessor, kMaxSlots> units;
    std::array<std::uint32_t, kMaxSlots> unitHash {};
    juce::CriticalSection prepareLock; // prepareToPlay vs refreshCabinets (never taken on the audio thread)

    mutable juce::CriticalSection rigLock;
    juce::String rigJson;      // UI rig preset (message thread)
    juce::String payloadJson;  // full sync payload persisted in state

    double currentRate = 44100.0;
    int maxBlock = 512;
    juce::AudioBuffer<float> dryBuf;
    std::vector<float> dryDelay[2]; int dryWrite = 0;
    Biquad dcHp, monoSideLp; float monoHz = -1.0f;
    float limiterEnv = 0.0f; // peak-hold brickwall: |out| <= ceiling by construction
    juce::SmoothedValue<float> sInput, sOutput, sMaster, sBalance;

    std::atomic<int> latencyTarget { 0 };
    int lastOsStages = 1;
    std::atomic<float> meterRms { 0 }, meterPeak { 0 }, meterGr { 0 };
    std::atomic<bool> uiRefreshRequested { false };
    bool applyingFromUi = false;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (FrankeinBoardAudioProcessor)
};
} // namespace ModularSoundTech
