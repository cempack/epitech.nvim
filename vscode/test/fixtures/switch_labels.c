static const int LIMIT = 4;

int same_char_and_number(int x)
{
    while (x > 0) {
        if (x == 'a') {
            x--;
        } else if (x == 97) {
            x--;
        } else if (x == 3) {
            x--;
        }
    }
    return x;
}

int same_escape_and_hex(int x)
{
    while (x > 0) {
        if (x == '\n') {
            x--;
        } else if (x == 0xA) {
            x--;
        } else if (x == 3) {
            x--;
        }
    }
    return x;
}

int const_variable(int x)
{
    while (x > 0) {
        if (x == 1) {
            x--;
        } else if (x == LIMIT) {
            x--;
        } else if (x == 3) {
            x--;
        }
    }
    return x;
}

int different_labels(int x)
{
    while (x > 0) {
        if (x == 'a') {
            x--;
        } else if (x == 98) {
            x--;
        } else if (x == '\0') {
            x--;
        }
    }
    return x;
}
