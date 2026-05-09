// 防止 Windows release 版多開 console 視窗
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    cardbox_lib::run()
}
