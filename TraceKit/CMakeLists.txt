# Can be added to ESP-IDF as a component or to a regular CMake project.
file(GLOB SHORE_FONTS "${CMAKE_CURRENT_LIST_DIR}/src/fonts/*.c")
set(SHORE_SRC src/model.c src/paint.c src/scene.c src/coast.c src/meter.c src/testcard.c src/light.c
              src/timeline.c src/shore_ui.c src/touch.c src/calibration.c src/desk.c src/feed.c
              src/compare.c src/ruler.c src/keypad.c src/picker.c src/palette.c src/timewheel.c
              src/countdown.c src/touch_filter.c src/trace.c src/guide.c src/guide_view.c
              src/sweep.c src/sweep_view.c ${SHORE_FONTS})
if(COMMAND idf_component_register)
    idf_component_register(SRCS ${SHORE_SRC} INCLUDE_DIRS include PRIV_INCLUDE_DIRS src)
else()
    add_library(shore_ui STATIC ${SHORE_SRC})
    target_include_directories(shore_ui PUBLIC include PRIVATE src)
    target_link_libraries(shore_ui PUBLIC lvgl::lvgl)
    if(NOT MSVC)
        target_link_libraries(shore_ui PUBLIC m)
    endif()
endif()
