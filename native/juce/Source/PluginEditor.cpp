#include "PluginEditor.h"
#include "BinaryData.h"
#include <cstddef>
#include <optional>
#include <vector>

namespace
{
juce::String getMimeTypeForFilename (const juce::String& filename)
{
    const auto ext = filename.fromLastOccurrenceOf (".", false, false).toLowerCase();

    if (ext == "html" || ext == "htm")  return "text/html";
    if (ext == "js" || ext == "mjs")    return "text/javascript";
    if (ext == "css")                   return "text/css";
    if (ext == "json" || ext == "map")  return "application/json";
    if (ext == "svg")                   return "image/svg+xml";
    if (ext == "png")                   return "image/png";
    if (ext == "jpg" || ext == "jpeg")  return "image/jpeg";
    if (ext == "gif")                   return "image/gif";
    if (ext == "webp")                  return "image/webp";
    if (ext == "ico")                   return "image/x-icon";
    if (ext == "woff2")                 return "font/woff2";
    if (ext == "woff")                  return "font/woff";
    if (ext == "ttf")                   return "font/ttf";
    if (ext == "otf")                   return "font/otf";
    if (ext == "mp4")                   return "video/mp4";
    if (ext == "mov")                   return "video/quicktime";
    if (ext == "wav")                   return "audio/wav";

    return "application/octet-stream";
}

// "/assets/index-BUqc79Qb.js?v=1#x" or "https://juce.backend/assets/..." -> "index-BUqc79Qb.js"
juce::String filenameFromRequest (const juce::String& request)
{
    auto path = request.upToFirstOccurrenceOf ("?", false, false)
                       .upToFirstOccurrenceOf ("#", false, false);
    path = juce::URL::removeEscapeChars (path).trim();

    auto filename = path.fromLastOccurrenceOf ("/", false, false);

    // Root, directory requests and extension-less SPA routes all resolve to the app shell.
    if (filename.isEmpty() || ! filename.containsChar ('.'))
        filename = "index.html";

    return filename;
}

// Exact replica of juce_build_tools::makeBinaryDataIdentifierName(): ' ' and '.' become '_',
// every other non [A-Za-z0-9_] character (e.g. '-') is DROPPED, a leading digit gets '_' prefixed.
juce::String binaryDataIdentifierFor (const juce::String& filename)
{
    auto id = filename.replaceCharacters (" .", "__")
                      .retainCharacters ("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_0123456789");

    if (id.isEmpty())
        return "unknown";

    if (juce::CharacterFunctions::isDigit (id[0]))
        id = "_" + id;

    return id;
}

std::optional<juce::WebBrowserComponent::Resource> makeResource (const char* data, int size, const juce::String& filename)
{
    if (data == nullptr || size <= 0)
        return std::nullopt;

    const auto* begin = reinterpret_cast<const std::byte*> (data);
    return juce::WebBrowserComponent::Resource { std::vector<std::byte> (begin, begin + size),
                                                 getMimeTypeForFilename (filename) };
}

std::optional<juce::WebBrowserComponent::Resource> serveEmbeddedWebUI (const juce::String& request)
{
    const auto filename = filenameFromRequest (request);
    int size = 0;

    // 1) Authoritative: match against the original file names recorded by juce_add_binary_data.
    for (int i = 0; i < BinaryData::namedResourceListSize; ++i)
        if (filename == juce::String::fromUTF8 (BinaryData::originalFilenames[i]))
            if (auto res = makeResource (BinaryData::getNamedResource (BinaryData::namedResourceList[i], size), size, filename))
                return res;

    // 2) Fallback: JUCE's identifier mangling.
    if (auto res = makeResource (BinaryData::getNamedResource (binaryDataIdentifierFor (filename).toRawUTF8(), size), size, filename))
        return res;

    DBG ("WebUI resource not embedded: " << request);
    return std::nullopt;
}
} // namespace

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
                       .withBackend (juce::WebBrowserComponent::Options::Backend::webview2)
                       .withWinWebView2Options (juce::WebBrowserComponent::Options::WinWebView2 {}
                                                    .withUserDataFolder (juce::File::getSpecialLocation (juce::File::tempDirectory)
                                                                             .getChildFile ("FrankeinBoard.WebView2")))
                       .withKeepPageLoadedWhenBrowserIsHidden()
                       .withResourceProvider ([] (const juce::String& path) { return serveEmbeddedWebUI (path); });

    webView = std::make_unique<juce::WebBrowserComponent> (options);
    webView->goToURL (juce::WebBrowserComponent::getResourceProviderRoot());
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
