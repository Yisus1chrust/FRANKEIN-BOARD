#pragma once

#include <juce_gui_extra/juce_gui_extra.h>
#include "PluginProcessor.h"

namespace ModularSoundTech
{
/**
 * FRANKEIN-BOARD editor: hosts the bundled Vite/React UI in a WebBrowserComponent (16:9, resizable).
 * Native bridge: FrankeinBridge.js (document-start user script) maps window.__JUCE__.setParameter / syncState
 * onto backend events handled here; host automation and post-DSP meters are pushed back into the page.
 */
class FrankeinBoardAudioProcessorEditor final : public juce::AudioProcessorEditor,
                                                private juce::Timer
{
public:
    explicit FrankeinBoardAudioProcessorEditor (FrankeinBoardAudioProcessor&);
    ~FrankeinBoardAudioProcessorEditor() override;

    void paint (juce::Graphics&) override;
    void resized() override;

    /** Same colour as the web UI body (#0e1116) so nothing flashes before the page paints. */
    static juce::Colour pageBackground() { return juce::Colour (0xff0e1116); }

private:
    void timerCallback() override;
    void layoutWebView();
    void pageLoaded();
    void tryHydrate();
    void pushHostRefresh();
    void pushMeters();

    FrankeinBoardAudioProcessor& processorRef;
    juce::ComponentBoundsConstrainer aspectConstrainer;
    bool pageHasLoaded = false, uiAcknowledged = false;
    int ticks = 0;

#if JUCE_WEB_BROWSER
    class WebView;
    std::unique_ptr<WebView> webView;
#endif

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (FrankeinBoardAudioProcessorEditor)
};
} // namespace ModularSoundTech
