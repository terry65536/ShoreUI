get_filename_component(SHORE_ROOT "${CMAKE_CURRENT_LIST_DIR}/../../.." ABSOLUTE)
get_filename_component(SHORE_NAME "${SHORE_ROOT}" NAME)
idf_component_register(SRCS "main.c" INCLUDE_DIRS "."
    PRIV_REQUIRES ${SHORE_NAME} esp_driver_spi esp_driver_gpio esp_driver_i2c esp_lcd esp_timer)
