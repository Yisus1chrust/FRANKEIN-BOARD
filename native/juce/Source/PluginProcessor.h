#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_dsp/juce_dsp.h>

namespace ModularSoundTech
{
/**
 * FRANKEIN-BOARD JUCE 8 AudioProcessor Skeleton
 * Mirrors the Web Audio prototype APVTS parameter tree (see apvts-map.md).
 */
class FrankeinBoardAudioProcessor : public juce::AudioProcessor
{
public:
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

private:
    // 3-Band Linkwitz-Riley 4th-order crossovers (250 Hz / 2500 Hz)
    juce::dsp::LinkwitzRileyFilter<float> lowpassXover;
    juce::dsp::LinkwitzRileyFilter<float> midHighpassXover;
    juce::dsp::LinkwitzRileyFilter<float> midLowpassXover;
    juce::dsp::LinkwitzRileyFilter<float> highpassXover;

    // Shared Eco (2x) / HQ (4x) oversampling pool
    std::unique_ptr<juce::dsp::Oversampling<float>> oversamplerEco2x;
    std::unique_ptr<juce::dsp::Oversampling<float>> oversamplerHq4x;

    // DC-blocking HPF (20 Hz) + Brickwall output limiter (-0.5 dBFS ceiling)
    juce::dsp::IIR::Filter<float> dcBlockerL;
    juce::dsp::IIR::Filter<float> dcBlockerR;
    juce::dsp::Limiter<float> brickwallLimiter;

    juce::SmoothedValue<float, juce::ValueSmoothingTypes::Linear> smoothedInputGain;
    juce::SmoothedValue<float, juce::ValueSmoothingTypes::Linear> smoothedOutputTrim;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (FrankeinBoardAudioProcessor)
};
} // namespace ModularSoundTech
