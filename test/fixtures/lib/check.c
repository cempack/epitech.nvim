/*
** Behaviour of the libmy templates (templates/my/), compiled and run by
** test/lib.lua when a C compiler is available. Prints each failure and
** exits 1 when there is one; the printing functions write the last lines.
*/

#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "my.h"

static int failures = 0;

static void check(int ok, char const *what)
{
    if (!ok) {
        printf("FAILED: %s\n", what);
        failures++;
    }
}

static int sign(int x)
{
    return (x > 0) - (x < 0);
}

static int reverse_cmp(char const *a, char const *b)
{
    return strcmp(b, a);
}

static void free_words(char **words)
{
    for (int i = 0; words[i] != NULL; i++) {
        free(words[i]);
    }
    free(words);
}

static void check_numbers(void)
{
    int tab[] = {5, -2, 9, 0, 3};
    int a = 1;
    int b = 2;

    check(my_getnbr("-2147483648") == INT_MIN, "my_getnbr INT_MIN");
    check(my_getnbr("2147483647") == INT_MAX, "my_getnbr INT_MAX");
    check(my_getnbr("2147483648") == 0, "my_getnbr overflow");
    check(my_getnbr("+--42abc") == 42, "my_getnbr signs");
    check(my_getnbr("--+-12") == -12, "my_getnbr minus");
    check(my_getnbr("x12") == 0, "my_getnbr no number");
    my_swap(&a, &b);
    check(a == 2 && b == 1, "my_swap");
    my_sort_int_array(tab, 5);
    check(tab[0] == -2 && tab[1] == 0 && tab[4] == 9, "my_sort_int_array");
    check(my_compute_power_rec(2, 10) == 1024, "power_rec");
    check(my_compute_power_rec(2, 31) == 0, "power_rec overflow");
    check(my_compute_power_it(-2, 3) == -8, "power_it");
    check(my_compute_power_it(10, 10) == 0, "power_it overflow");
    check(my_compute_factorial_it(5) == 120, "factorial_it");
    check(my_compute_factorial_rec(12) == 479001600, "factorial_rec");
    check(my_compute_factorial_rec(13) == 0, "factorial_rec overflow");
    check(my_compute_square_root(2147395600) == 46340, "square root");
    check(my_compute_square_root(15) == 0, "no square root");
    check(my_is_prime(2147483647) && !my_is_prime(1) && !my_is_prime(91), "is_prime");
    check(my_find_prime_sup(14) == 17 && my_find_prime_sup(-5) == 2, "find_prime_sup");
    check(my_find_prime_sup(INT_MAX) == INT_MAX, "find_prime_sup INT_MAX");
    check(my_nbrlen(0) == 1 && my_nbrlen(-123) == 4, "nbrlen");
    check(my_nbrlen(INT_MIN) == 11, "nbrlen INT_MIN");
    check(my_abs(-4) == 4 && my_abs(3) == 3, "abs");
    check(my_getnbr_base("-ff", "0123456789abcdef") == -255, "getnbr_base hex");
    check(my_getnbr_base("101", "01") == 5, "getnbr_base binary");
    check(my_getnbr_base("-80000000", "0123456789abcdef") == INT_MIN, "getnbr_base INT_MIN");
}

static void check_strings(void)
{
    char buf[64];
    char word[] = "hello";
    char text[] = "Hello World 42ab";
    char *copy = my_strdup("dup");

    check(my_strlen("") == 0 && my_strlen("abc") == 3, "my_strlen");
    check(strcmp(my_strcpy(buf, "abc"), "abc") == 0, "my_strcpy");
    memset(buf, 'x', 10);
    my_strncpy(buf, "ab", 5);
    check(buf[2] == '\0' && buf[4] == '\0' && buf[5] == 'x', "my_strncpy pads");
    check(strcmp(my_revstr(word), "olleh") == 0, "my_revstr");
    check(my_strstr(text, "World") == text + 6, "my_strstr");
    check(my_strstr(text, "xyz") == NULL, "my_strstr none");
    check(sign(my_strcmp("abc", "abd")) == -1, "my_strcmp");
    check(sign(my_strcmp("\xe9", "a")) == 1, "my_strcmp unsigned");
    check(my_strncmp("abcx", "abcy", 3) == 0, "my_strncmp");
    strcpy(buf, "hEy 42aB cd-ef+gh");
    check(strcmp(my_strcapitalize(buf), "Hey 42ab Cd-Ef+Gh") == 0, "strcapitalize");
    strcpy(buf, "aBc");
    check(strcmp(my_strupcase(buf), "ABC") == 0, "strupcase");
    check(strcmp(my_strlowcase(buf), "abc") == 0, "strlowcase");
    check(my_str_isalpha("abZ") && !my_str_isalpha("a1"), "str_isalpha");
    check(my_str_isnum("") && !my_str_isnum("1a"), "str_isnum");
    check(my_str_islower("ab") && !my_str_isupper("Ab"), "str_islower/isupper");
    check(my_str_isprintable("a ~") && !my_str_isprintable("\n"), "isprintable");
    strcpy(buf, "ab");
    check(strcmp(my_strcat(buf, "cd"), "abcd") == 0, "my_strcat");
    check(strcmp(my_strncat(buf, "efgh", 2), "abcdef") == 0, "my_strncat");
    check(copy != NULL && strcmp(copy, "dup") == 0, "my_strdup");
    free(copy);
}

static void check_arrays(void)
{
    char **words = my_str_to_word_array("  one\ttwo  three ", ' ');
    char *fruits[] = {"pear", "apple", "fig", NULL};
    char *args[] = {"b", "a", "c"};
    char *joined = concat_params(3, args);

    check(words[3] == NULL && strcmp(words[1], "two") == 0, "word array");
    free_words(words);
    words = my_str_to_word_array("a,,b,", ',');
    check(strcmp(words[1], "b") == 0 && words[2] == NULL, "word array sep");
    free_words(words);
    my_sort_word_array(fruits);
    check(strcmp(fruits[0], "apple") == 0, "sort_word_array");
    my_advanced_sort_word_array(fruits, &reverse_cmp);
    check(strcmp(fruits[0], "pear") == 0, "advanced_sort_word_array");
    check(strcmp(joined, "b\na\nc") == 0, "concat_params");
    free(joined);
}

int main(void)
{
    char *args[] = {"b", "a"};
    struct info_param *params = my_params_to_array(2, args);

    check_numbers();
    check_strings();
    check_arrays();
    check(params[0].length == 1 && params[2].str == NULL, "params_to_array");
    fflush(stdout);
    my_put_nbr(INT_MIN);
    my_putchar(' ');
    my_putnbr_base(255, "0123456789ABCDEF");
    my_isneg(-1);
    my_putchar('\n');
    my_showstr("a\tb\n");
    my_putchar('\n');
    my_showmem("hello world!", 12);
    my_show_param_array(params);
    my_sort_params(2, args);
    return failures > 0;
}
