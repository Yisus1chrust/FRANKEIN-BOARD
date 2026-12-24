cmake_minimum_required(VERSION 3.22)
project(FrankeinBoard VERSION 3.0.0)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Fetch or locate JUCE 8 (configure JUCE_DIR or FetchContent in Abacus AI build step)
if(DEFINED ENV{JUCE_DIR})
    add_subdirectory($ENV{JUCE_DIR} JUCE)
else()
    include(FetchContent)
    FetchContent_Declare(
        JUCE
        GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
        GIT_TAG 8.0.4
    )
    FetchContent_MakeAvailable(JUCE)
endif()

file(GLOB_RECURSE WEBUI_FILES CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/../../dist/*")
if(WEBUI_FILES STREQUAL "")
    message(FATAL_ERROR "dist/ is empty. Run npm run build before configuring JUCE targets.")
endif()
juce_add_binary_data(FrankeinBoardWebUI SOURCES ${WEBUI_FILES})

juce_add_plugin(FrankeinBoard
    COMPANY_NAME "Modular Sound Technologies"
    BUNDLE_ID "com.modularsoundtech.frankeinboard"
    IS_SYNTH FALSE
    NEEDS_MIDI_INPUT FALSE
    NEEDS_MIDI_OUTPUT FALSE
    IS_MIDI_EFFECT FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD FALSE
    PLUGIN_MANUFACTURER_CODE Mst8
    PLUGIN_CODE FrkB
    FORMATS VST3 AU Standalone
    PRODUCT_NAME "FRANKEIN-BOARD"
    NEEDS_WEB_BROWSER TRUE
    NEEDS_WEBVIEW2 TRUE
)


target_sources(FrankeinBoard
    PRIVATE
        Source/PluginProcessor.cpp
        Source/PluginProcessor.h
        Source/PluginEditor.cpp
        Source/PluginEditor.h
)

target_compile_definitions(FrankeinBoard
    PUBLIC
        JUCE_WEB_BROWSER=1
        JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1
        JUCE_USE_CURL=0
        JUCE_VST3_CAN_REPLACE_VST2=0
)

target_link_libraries(FrankeinBoard
    PRIVATE
        FrankeinBoardWebUI
        juce::juce_audio_utils
        juce::juce_dsp
        juce::juce_gui_extra
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_lto_flags
        juce::juce_recommended_warning_flags
)
