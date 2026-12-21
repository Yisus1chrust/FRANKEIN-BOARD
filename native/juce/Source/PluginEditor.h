#pragma once

#include <juce_gui_extra/juce_gui_extra.h>
#include "PluginProcessor.h"

namespace ModularSoundTech
{
/**
 * FRANKEIN-BOARD JUCE 8 WebView-ready PluginEditor skeleton.
 * Aspect-locked 16:9 (1600x900) editor frame hosting either the bundled Vite/React UI
 * via juce::WebBrowserComponent or native controls in Abacus AI builds.
 */
class FrankeinBoardAudioProcessorEditor final : public juce::AudioProcessorEditor
{
public:
    explicit FrankeinBoardAudioProcessorEditor (FrankeinBoardAudioProcessor&);
    ~FrankeinBoardAudioProcessorEditor() override;

    void paint (juce::Graphics&) override;
    void resized() override;

private:
    FrankeinBoardAudioProcessor& processorRef;
    juce::ComponentBoundsConstrainer aspectConstrainer;

#if JUCE_WEB_BROWSER
    std::unique_ptr<juce::WebBrowserComponent> webView;
#endif

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (FrankeinBoardAudioProcessorEditor)
};
} // namespace ModularSoundTech
