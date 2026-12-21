#include "PluginProcessor.h"
#include "PluginEditor.h"
#include <cmath>

namespace ModularSoundTech
{
FrankeinBoardAudioProcessor::FrankeinBoardAudioProcessor()
    : AudioProcessor (BusesProperties()
                          .withInput  ("Input",  juce::AudioChannelSet::stereo(), true)
                          .withOutput ("Output", juce::AudioChannelSet::stereo(), true)),
      apvts (*this, nullptr, "FRANKEIN_BOARD_APVTS", createParameterLayout())
{
}

FrankeinBoardAudioProcessor::~FrankeinBoardAudioProcessor() = default;

juce::AudioProcessorValueTreeState::ParameterLayout
FrankeinBoardAudioProcessor::createParameterLayout()
{
    std::vector<std::unique_ptr<juce::RangedAudioParameter>> params;

    // Global Rig Controls
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.inputGainDb", "Input Gain", juce::NormalisableRange<float> (-24.0f, 24.0f, 0.1f), 0.0f));
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.masterMix", "Master Mix", juce::NormalisableRange<float> (0.0f, 1.0f, 0.001f), 1.0f));
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.outputTrimDb", "Output Trim", juce::NormalisableRange<float> (-24.0f, 12.0f, 0.1f), 0.0f));
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.bpm", "Tempo BPM", juce::NormalisableRange<float> (40.0f, 240.0f, 1.0f), 118.0f));
    params.push_back (std::make_unique<juce::AudioParameterChoice> (
        "global.oversampling", "Oversampling", juce::StringArray { "eco2x", "hq4x" }, 1));
    params.push_back (std::make_unique<juce::AudioParameterBool> (
        "global.ecoShedEnabled", "Auto Eco CPU Shed", true));
    params.push_back (std::make_unique<juce::AudioParameterBool> (
        "global.limiterEnabled", "Brickwall Limiter Enabled", true));
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.limiterCeilingDb", "Limiter Ceiling dBFS", juce::NormalisableRange<float> (-6.0f, -0.1f, 0.1f), -0.5f));
    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        "global.lrBalance", "L/R Stereo Balance", juce::NormalisableRange<float> (-1.0f, 1.0f, 0.01f), 0.0f));
    params.push_back (std::make_unique<juce::AudioParameterBool> (
        "global.dcBlockEnabled", "20 Hz DC Blocker", true));
    params.push_back (std::make_unique<juce::AudioParameterChoice> (
        "global.monoBelowHz", "Mono-Below Guard Hz", juce::StringArray { "0", "80", "120", "180", "250" }, 1));

    // Custom Workbench Enclosure Controls (up to 6 knobs + 3 switches)
    params.push_back (std::make_unique<juce::AudioParameterBool> (
        "workbench.engaged", "Enclosure Engaged", true));

    for (int i = 0; i < 6; ++i)
    {
        const auto prefix = "workbench.knob" + juce::String (i);
        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            prefix + ".value", "Knob " + juce::String (i + 1) + " Value", 0.0f, 1.0f, 0.5f));
        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            prefix + ".depth", "Knob " + juce::String (i + 1) + " Depth", 0.0f, 1.0f, 0.65f));
        params.push_back (std::make_unique<juce::AudioParameterFloat> (
            prefix + ".smoothingMs", "Knob " + juce::String (i + 1) + " Smoothing", 5.0f, 50.0f, 18.0f));
    }

    for (int i = 0; i < 3; ++i)
    {
        const auto prefix = "workbench.switch" + juce::String (i);
        params.push_back (std::make_unique<juce::AudioParameterInt> (
            prefix + ".activeIndex", "Switch " + juce::String (i + 1), 0, 2, 0));
    }

    return { params.begin(), params.end() };
}

void FrankeinBoardAudioProcessor::prepareToPlay (double sampleRate, int samplesPerBlock)
{
    juce::dsp::ProcessSpec spec;
    spec.sampleRate = sampleRate;
    spec.maximumBlockSize = static_cast<juce::uint32> (samplesPerBlock);
    spec.numChannels = static_cast<juce::uint32> (getTotalNumOutputChannels());

    lowpassXover.prepare (spec);
    lowpassXover.setType (juce::dsp::LinkwitzRileyFilterType::lowpass);
    midHighpassXover.prepare (spec);
    midHighpassXover.setType (juce::dsp::LinkwitzRileyFilterType::highpass);
    midLowpassXover.prepare (spec);
    midLowpassXover.setType (juce::dsp::LinkwitzRileyFilterType::lowpass);
    highpassXover.prepare (spec);
    highpassXover.setType (juce::dsp::LinkwitzRileyFilterType::highpass);

    oversamplerEco2x = std::make_unique<juce::dsp::Oversampling<float>> (
        spec.numChannels, 1, juce::dsp::Oversampling<float>::filterHalfBandPolyphaseIIR, true);
    oversamplerHq4x = std::make_unique<juce::dsp::Oversampling<float>> (
        spec.numChannels, 2, juce::dsp::Oversampling<float>::filterHalfBandPolyphaseIIR, true);
    oversamplerEco2x->initProcessing (static_cast<size_t> (samplesPerBlock));
    oversamplerHq4x->initProcessing (static_cast<size_t> (samplesPerBlock));

    const auto dcCoeffs = juce::dsp::IIR::Coefficients<float>::makeHighPass (sampleRate, 20.0f, 0.7071f);
    dcBlockerL.coefficients = dcCoeffs;
    dcBlockerR.coefficients = dcCoeffs;
    dcBlockerL.reset();
    dcBlockerR.reset();

    brickwallLimiter.prepare (spec);
    brickwallLimiter.setThreshold (-0.5f);
    brickwallLimiter.setRelease (55.0f);

    smoothedInputGain.reset (sampleRate, 0.018);
    smoothedOutputTrim.reset (sampleRate, 0.018);
}

void FrankeinBoardAudioProcessor::releaseResources() {}

bool FrankeinBoardAudioProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    return layouts.getMainOutputChannelSet() == juce::AudioChannelSet::stereo();
}

void FrankeinBoardAudioProcessor::processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&)
{
    juce::ScopedNoDenormals noDenormals;

    const float inDb = apvts.getRawParameterValue ("global.inputGainDb")->load();
    const float outDb = apvts.getRawParameterValue ("global.outputTrimDb")->load();
    const float lrBal = apvts.getRawParameterValue ("global.lrBalance")->load();
    const bool dcOn = apvts.getRawParameterValue ("global.dcBlockEnabled")->load() > 0.5f;
    const bool limOn = apvts.getRawParameterValue ("global.limiterEnabled")->load() > 0.5f;
    const float limCeiling = apvts.getRawParameterValue ("global.limiterCeilingDb")->load();

    brickwallLimiter.setThreshold (limCeiling);

    smoothedInputGain.setTargetValue (juce::Decibels::decibelsToGain (inDb));
    smoothedOutputTrim.setTargetValue (juce::Decibels::decibelsToGain (outDb));

    // Apply input gain, L/R balance, optional 20 Hz DC blocker & output trim
    for (int ch = 0; ch < buffer.getNumChannels(); ++ch)
    {
        const float chBal = (ch == 0)
            ? juce::jlimit (0.0f, 1.0f, 1.0f - juce::jmax (0.0f, lrBal))
            : juce::jlimit (0.0f, 1.0f, 1.0f - juce::jmax (0.0f, -lrBal));
        auto* data = buffer.getWritePointer (ch);
        for (int n = 0; n < buffer.getNumSamples(); ++n)
        {
            const float gIn = smoothedInputGain.getNextValue();
            const float gOut = smoothedOutputTrim.getNextValue();
            float s = data[n] * gIn * chBal;
            if (dcOn)
                s = (ch == 0) ? dcBlockerL.processSample (s) : dcBlockerR.processSample (s);
            data[n] = s * gOut;
        }
    }

    if (limOn)
    {
        juce::dsp::AudioBlock<float> block (buffer);
        juce::dsp::ProcessContextReplacing<float> context (block);
        brickwallLimiter.process (context);
    }
}

juce::AudioProcessorEditor* FrankeinBoardAudioProcessor::createEditor()
{
    return new FrankeinBoardAudioProcessorEditor (*this);
}

void FrankeinBoardAudioProcessor::getStateInformation (juce::MemoryBlock& destData)
{
    if (auto xml = apvts.copyState().createXml())
        copyXmlToBinary (*xml, destData);
}

void FrankeinBoardAudioProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    if (auto xml = getXmlFromBinary (data, sizeInBytes))
        apvts.replaceState (juce::ValueTree::fromXml (*xml));
}
} // namespace ModularSoundTech

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new ModularSoundTech::FrankeinBoardAudioProcessor();
}
