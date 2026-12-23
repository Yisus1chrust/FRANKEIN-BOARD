#include "PluginEditor.h"
#include "BinaryData.h"
#include <cstddef>
#include <optional>
#include <vector>

namespace ModularSoundTech
{
FrankeinBoardAudioProcessorEditor::FrankeinBoardAudioProcessorEditor (
    FrankeinBoardAudioProcessor& p)
    : AudioProcessorEditor (&p), processorRef (p)
{
    aspectConstrainer.setFixedAspectRatio (16.0 / 9.0);
    aspectConstrainer.setSizeLimits (960, 540, 2560, 1440);
    setConstrainer (&aspectConstrainer);
    setResizable (true, true);
    setSize (1280, 720);

#if JUCE_WEB_BROWSER
    auto options = juce::WebBrowserComponent::Options {}
                       .withResourceProvider(
                           [] (const juce::String& url) -> std::optional<juce::WebBrowserComponent::Resource>
                           {
                               auto path = juce::URL (url).getSubPath();
                               if (path.isEmpty() || path == "/")
                                   path = "/index.html";

                               if (path.startsWithChar ('/'))
                                   path = path.substring (1);

                               auto name = path.replaceCharacters (".-/", "___");
                               int dataSize = 0;
                               const char* data = BinaryData::getNamedResource (name.toRawUTF8(), dataSize);

                               if (data == nullptr)
                                   return std::nullopt;

                               juce::String mime = "text/plain";
                               if (path.endsWithIgnoreCase (".html")) mime = "text/html";
                               else if (path.endsWithIgnoreCase (".js") || path.endsWithIgnoreCase (".mjs")) mime = "application/javascript";
                               else if (path.endsWithIgnoreCase (".css")) mime = "text/css";
                               else if (path.endsWithIgnoreCase (".json")) mime = "application/json";
                               else if (path.endsWithIgnoreCase (".png")) mime = "image/png";
                               else if (path.endsWithIgnoreCase (".svg")) mime = "image/svg+xml";

                               return juce::WebBrowserComponent::Resource {
                                   std::vector<std::byte> (reinterpret_cast<const std::byte*> (data),
                                                           reinterpret_cast<const std::byte*> (data) + dataSize),
                                   mime
                               };
                           },
                           "juce://localhost")
                       .withKeepPageLoadedWhenBrowserIsHidden();

    webView = std::make_unique<juce::WebBrowserComponent> (options);
    webView->goToURL ("juce://localhost/index.html");
    addAndMakeVisible (*webView);
#endif
}

FrankeinBoardAudioProcessorEditor::~FrankeinBoardAudioProcessorEditor() = default;

void FrankeinBoardAudioProcessorEditor::paint (juce::Graphics& g)
{
    g.fillAll (juce::Colour::fromRGB (16, 20, 27));
#if ! JUCE_WEB_BROWSER
    g.setColour (juce::Colour::fromRGB (247, 244, 236));
    g.setFont (juce::FontOptions (22.0f, juce::Font::bold));
    g.drawFittedText ("FRANKEIN-BOARD // MODULAR SOUND TECHNOLOGIES",
                      getLocalBounds().reduced (24),
                      juce::Justification::centred,
                      1);
#endif
}

void FrankeinBoardAudioProcessorEditor::resized()
{
#if JUCE_WEB_BROWSER
    if (webView != nullptr)
        webView->setBounds (getLocalBounds());
#endif
}
} // namespace ModularSoundTech
