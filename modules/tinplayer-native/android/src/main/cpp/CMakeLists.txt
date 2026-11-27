cmake_minimum_required(VERSION 3.22.1)
project(tinplayer_fluidsynth LANGUAGES CXX)

find_package(fluidsynth-android REQUIRED CONFIG)
add_library(tinplayer_fluidsynth SHARED fluidsynth_bridge.cpp)
target_compile_features(tinplayer_fluidsynth PRIVATE cxx_std_17)
target_link_libraries(tinplayer_fluidsynth PRIVATE fluidsynth-android::fluidsynth log)
